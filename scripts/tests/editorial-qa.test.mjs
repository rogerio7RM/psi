import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { normalizeAgendaStatus } from '../agenda-status.mjs';
import { changeUnit, parseMarketChange } from '../market-change.mjs';

const scripts = fileURLToPath(new URL('../', import.meta.url));
const fixture = () => ({
  schemaVersion: 2, date: '261201', kind: 'morning', label: 'Morning Brief',
  title: 'Fixture de regressão editorial', updatedAtMadrid: '2026-12-01T09:34:30.301Z',
  summary: 'O ouro avançou 0,40% e o USD/BRL recuou 0,11%.',
  markets: [
    { name: 'S&P 500 FUTUROS', value: 7345, change: 0.1, unit: '%', context: 'Futuros em alta de 0,10%.' },
    { name: 'GOLD', value: 3680.5, change: 0.4, unit: '%', context: 'Ouro em alta de 0,40%.' },
    { name: 'USD/BRL', value: 5.56, change: -0.11, unit: '%', context: 'Dólar em queda de 0,11%.' },
    { name: 'US 10Y TREASURY', value: 4.97, change: 4, unit: 'rendimento em %; variação em pontos-base', context: 'Rendimento com avanço de 4 pontos-base.' }
  ],
  drivers: [1, 2, 3].map(number => ({ number, reason: 'Tema de teste', impact: 'Contexto de teste.' })),
  sections: ['Market Pulse', 'Premarket Movers', 'Earnings Radar', 'Market Themes', 'Brasil → EUA', 'O que observar hoje']
    .map(name => ({ name, content: 'Texto de teste.' })),
  agenda: [{ officialDate: '2026-12-01', name: 'Indicador de teste', timeNewYork: '08:55 (EST)', timeMadrid: '14:55 (CET)', status: 'FUTURO', consensus: 'Não disponível', previous: '11,3%', result: 'Ainda não divulgado' }],
  sources: ['https://example.com/market', 'https://example.com/calendar']
});

const research = {
  date: '2026-12-01', kind: 'morning', asOf: '2026-12-01T09:33:44.194Z',
  research: {
    answer: `**I. US Market Snapshot**
| Asset | Level | Change | Status |
|---|---|---|---|
| S&P 500 Futures | ~7,345.00 | +0.10% | Current |
| Gold | $3,680.50 | +0.40% | Prior Close |
| USD/BRL | 5.56 | -0.11% | Prior Close |
| US 10Y Treasury | 4.97% | +4 bps | Current |
`,
    sources: ['https://example.com/market', 'https://example.com/calendar']
  }
};

function workspace(t, edition = fixture()) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'psi-editorial-qa-'));
  t.after(() => {
    assert.equal(path.dirname(dir), path.resolve(os.tmpdir()));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const editionPath = path.join(dir, 'edition.json');
  const researchPath = path.join(dir, 'research.json');
  const writeEdition = value => fs.writeFileSync(editionPath, JSON.stringify(value));
  writeEdition(edition);
  fs.writeFileSync(researchPath, JSON.stringify(research));
  const run = script => spawnSync(process.execPath, [path.join(scripts, script), editionPath, researchPath], {
    encoding: 'utf8', cwd: dir, timeout: 15000,
    env: { ...process.env, EDITORIAL_STRICT_QA: 'true', EDITORIAL_SYNTHETIC_TEST: 'false' }
  });
  return { dir, editionPath, researchPath, writeEdition, run };
}

function passed(result) {
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr || result.stdout);
}

test('agenda normalizes explicit future/released aliases without guessing ambiguous states', () => {
  for (const status of ['FUTURO', 'Previsto', 'Agendado; ainda não divulgado', ' Programado; ainda   não publicado ', 'Scheduled; not yet released']) {
    assert.equal(normalizeAgendaStatus(status), 'FUTURO');
  }
  for (const status of ['JÁ DIVULGADO', 'Ja divulgado', 'Publicado', 'RELEASED']) {
    assert.equal(normalizeAgendaStatus(status), 'JÁ DIVULGADO');
  }
  for (const status of ['Cancelado', 'Agendado; já divulgado', 'Não confirmado', 'Não divulgado; cancelado', '', null]) {
    assert.equal(normalizeAgendaStatus(status), status);
  }
});

test('validator keeps rejecting unknown status, missing released result and wrong date', t => {
  const w = workspace(t);
  passed(w.run('validate-editorial.mjs'));
  for (const [changes, error] of [
    [{ status: 'Cancelado' }, /invalid status "Cancelado"; expected FUTURO or JÁ DIVULGADO/],
    [{ status: 'JÁ DIVULGADO', result: '' }, /released event requires result/],
    [{ officialDate: '2026-11-30' }, /officialDate differs from edition date/]
  ]) {
    const edition = fixture();
    Object.assign(edition.agenda[0], changes);
    w.writeEdition(edition);
    const result = w.run('validate-editorial.mjs');
    assert.equal(result.status, 1);
    assert.match(result.stderr, error);
  }
});

test('generator constrains status enum and canonicalizes the observed model response without API calls', t => {
  const edition = fixture();
  edition.agenda[0].status = 'Agendado; ainda não divulgado';
  const w = workspace(t, edition);
  fs.mkdirSync(path.join(w.dir, 'src/react-app/editions'), { recursive: true });
  const preload = path.join(w.dir, 'offline-openai.mjs');
  fs.writeFileSync(preload, `
import assert from 'node:assert/strict';
import fs from 'node:fs';
globalThis.fetch = async (url, options) => {
  assert.equal(url, 'https://api.openai.com/v1/responses');
  const request = JSON.parse(options.body);
  assert.deepEqual(request.text.format.schema.properties.agenda.items.properties.status.enum, ['FUTURO', 'JÁ DIVULGADO']);
  return { ok: true, json: async () => ({ output_text: fs.readFileSync(${JSON.stringify(w.editionPath)}, 'utf8') }) };
};
`);
  const result = spawnSync(process.execPath, ['--import', pathToFileURL(preload).href, path.join(scripts, 'generate-editorial-v2.mjs'), 'morning'], {
    encoding: 'utf8', cwd: w.dir, timeout: 15000,
    env: { ...process.env, EDITORIAL_RESEARCH_PROVIDER: 'bigdata', EDITORIAL_PROVIDER: 'openai', OPENAI_API_KEY: 'offline-test', EDITORIAL_RESEARCH_FILE: w.researchPath, EDITORIAL_TEST_DATE: '2026-12-01', EDITORIAL_SYNTHETIC_TEST: 'false' }
  });
  passed(result);
  const generated = JSON.parse(fs.readFileSync(path.join(w.dir, 'src/react-app/editions/261201.json'), 'utf8'));
  assert.deepEqual(generated.agenda, [{ ...edition.agenda[0], status: 'FUTURO' }]);
  w.writeEdition(generated);
  passed(w.run('validate-editorial.mjs'));
  passed(w.run('audit-bigdata-edition.mjs'));
});

test('audit handles bps and binds gold movement before the following USD/BRL decline', t => {
  const w = workspace(t);
  passed(w.run('audit-bigdata-edition.mjs'));
  const edition = fixture();
  edition.summary = 'O ouro ficou estável e o USD/BRL recuou 0,11%.';
  w.writeEdition(edition);
  passed(w.run('audit-bigdata-edition.mjs'));
});

test('audit still selects the semantic change column instead of absolute index points', t => {
  const w = workspace(t);
  const pack = structuredClone(research);
  pack.research.answer = pack.research.answer.split('\n').map(line => {
    if (!line.startsWith('|')) return line;
    const cells = line.split('|');
    cells.splice(3, 0, line.includes('Asset') ? ' Change (points) ' : line.includes('---') ? '---' : ' 999 ');
    return cells.join('|');
  }).join('\n');
  fs.writeFileSync(w.researchPath, JSON.stringify(pack));
  passed(w.run('audit-bigdata-edition.mjs'));
});

test('audit still rejects numerical mismatches, wrong change units and real gold contradictions', t => {
  const w = workspace(t);
  for (const [mutate, error] of [
    [x => { x.markets[3].change = 0.04; }, /change 0.04 vs Bigdata 4/],
    [x => { x.markets[3].unit = '%'; }, /change unit % vs Bigdata bps/],
    [x => { x.markets[3].value = 5.97; }, /value 5.97 vs Bigdata 4.97/],
    [x => { x.summary = 'O ouro recuou 0,40% e o USD/BRL subiu.'; }, /ouro described as falling/],
    [x => { x.sections[2].content = 'O ouro caiu no período.'; }, /ouro described as falling/]
  ]) {
    const edition = fixture();
    mutate(edition);
    w.writeEdition(edition);
    const result = w.run('audit-bigdata-edition.mjs');
    assert.equal(result.status, 1);
    assert.match(result.stderr, error);
  }
});

test('market changes retain their numeric units through golden formatting', t => {
  assert.equal(parseMarketChange('+4 bps'), 4);
  assert.equal(parseMarketChange('-2 basis points'), -2);
  assert.equal(parseMarketChange('+0.40%'), 0.4);
  assert.ok(Number.isNaN(parseMarketChange('Unavailable')));
  assert.equal(changeUnit('yield in %; change in basis points'), 'bps');
  assert.equal(changeUnit('Change (bps) +4'), 'bps');
  const w = workspace(t);
  passed(w.run('format-morning-golden.mjs'));
  const golden = JSON.parse(fs.readFileSync(w.editionPath, 'utf8'));
  assert.equal(golden.markets[3].value, '+4 pb');
  assert.equal(golden.markets[1].value, '+0,40%');
  assert.equal(golden.markets[2].value, '-0,11%');
});
