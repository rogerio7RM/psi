import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { collectFreeResearch, copiedPassage, googleQuestion, madridDate, parseEarnings, parseQuote, parseRss, shiftDate, validateFreeResearch } from '../free-research.mjs';
import { assembleFreeEdition, freeNarrativeIssues } from '../free-edition.mjs';
import { buildFreeDraft } from '../structured-morning.mjs';

const now = new Date('2026-12-07T10:00:00Z');
const pack = () => ({ provider: 'free-web', date: '2026-12-07', kind: 'morning', asOf: now.toISOString(),
  research: { answer: 'Notícia recente sobre futuros e perspectivas para os balanços das empresas. '.repeat(6),
    sources: [{ title: 'Market', url: 'https://example.com/market' }, { title: 'Calendar', url: 'https://example.com/calendar' }] } });
const item = (id, stamp = now.toUTCString()) => `<item><title><![CDATA[Mercados &amp; juros ${id}]]></title><link>https://example.com/${id}</link><pubDate>${stamp}</pubDate><description>&lt;p&gt;Futuros e empresas em foco antes da abertura. Juros e balanços orientam a expectativa dos investidores.&lt;/p&gt;</description><source>Jornal</source></item>`;

test('question uses exact dates including month/year rollover and Madrid timezone', () => {
  assert.equal(shiftDate('2026-12-31', 1), '2027-01-01');
  assert.equal(madridDate(new Date('2026-12-06T23:30:00Z')), '2026-12-07');
  assert.match(googleQuestion('2026-12-31'), /2026-12-31 ou 2027-01-01/);
  assert.throws(() => shiftDate('2026-02-30', 1), /Invalid/);
});

test('RSS handles CDATA, entities and excludes unknown, future or stale timestamps', () => {
  const xml = `<rss>${item('ok')}${item('old', 'Fri, 04 Dec 2026 10:00:00 GMT')}${item('future', 'Tue, 08 Dec 2026 10:00:00 GMT')}${item('missing', '')}</rss>`;
  const items = parseRss(xml, { now });
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Mercados & juros ok');
  assert.equal(items[0].publisher, 'Jornal');
  assert.doesNotMatch(items[0].excerpt, /<p>|&lt;/);
});

test('earnings calendar preserves tomorrow and does not treat last year or forecast EPS as actual', () => {
  const [event] = parseEarnings({ data: { rows: [{ symbol: 'ABC', name: 'Example', marketCap: '$100,000', time: 'time-after-hours', lastYearRptDt: '12/09/2025', epsForecast: '$2' }] } }, '2026-12-08');
  assert.equal(event.date, '2026-12-08');
  assert.equal(event.timing, 'após o fechamento');
  assert.match(event.status, /não confirma divulgação/);
  assert.equal(event.consensusEPS, '$2');
  assert.ok(!Object.hasOwn(event, 'result'));
  assert.deepEqual(parseEarnings({ data: { rows: [] } }, '2026-12-08'), []);
  assert.throws(() => parseEarnings({ data: null }, '2026-12-08'), /unavailable/);
});

test('quote keeps one futures contract, correct sign and approximate change; rejects old observations', () => {
  const data = { chart: { result: [{ meta: { symbol: 'ES=F', instrumentType: 'FUTURE', regularMarketTime: +now / 1000, regularMarketPrice: 5990, chartPreviousClose: 6000 } }] } };
  assert.equal(parseQuote(data, { name: 'S&P 500 FUTUROS', symbol: 'ES=F', now }).change, -0.17);
  assert.throws(() => parseQuote(data, { name: 'Nasdaq', symbol: 'NQ=F', now }), /unavailable/);
  data.chart.result[0].meta.regularMarketTime -= 5 * 60 * 60;
  assert.throws(() => parseQuote(data, { name: 'S&P', symbol: 'ES=F', now }), /stale/);
});

test('partial public-source failures keep useful recent news and never invoke paid services', async () => {
  const calls = [];
  const result = await collectFreeResearch({ date: '2026-12-07', now, log: () => {}, fetchImpl: async url => {
    calls.push(url);
    if (new URL(url).hostname === 'news.google.com') return new Response(`<rss>${item('one')}${item('two')}</rss>`);
    throw Error('unavailable');
  } });
  assert.equal(result.research.articles.length, 2);
  assert.deepEqual(result.research.markets, []);
  assert.deepEqual(result.research.earnings, []);
  assert.equal(result.warnings.length, 8);
  assert.ok(calls.every(url => !/bigdata|openai|ollama/i.test(url)));
  await assert.rejects(collectFreeResearch({ date: '2026-12-07', now, log: () => {}, fetchImpl: async () => { throw Error('offline'); } }), /no paid fallback/);
});

test('cached research cannot be relabeled fresh or accepted with fabricated source URLs', () => {
  assert.equal(validateFreeResearch(pack(), { date: '2026-12-07', now }).provider, 'free-web');
  for (const change of [{ date: '2026-12-06' }, { kind: 'afterclose' }, { provider: 'bigdata' }, { asOf: '2026-12-06T10:00:00Z' }, { asOf: '2026-12-07T12:00:00Z' }]) {
    assert.throws(() => validateFreeResearch({ ...pack(), ...change }, { date: '2026-12-07', now }));
  }
  const bad = pack();
  bad.research.sources = ['javascript:alert(1)', 'not a link'];
  assert.throws(() => validateFreeResearch(bad, { date: '2026-12-07', now }), /source links/);
});

test('structured prose follows observed market direction and never invents missing prices', () => {
  const research = { articles:[],earnings:[],markets:[{name:'NASDAQ-100 FUTUROS',change:-1},{name:'S&P 500 FUTUROS',change:-0.2}] };
  const draft = buildFreeDraft(research);
  assert.match(draft.summary,/quedas predominam/);
  assert.match(draft.drivers[0].impact,/NASDAQ-100 FUTUROS apresenta queda/);
  research.markets = [];
  assert.doesNotMatch(buildFreeDraft(research).summary,/altas predominam|quedas predominam/);
  assert.throws(()=>buildFreeDraft({answer:'Plain text'}),/pasted prose is not interpreted/);
});

test('originality check detects long exact passages without rejecting short facts', () => {
  const answer = 'Investidores acompanham nesta manhã os próximos resultados das empresas de tecnologia enquanto os juros americanos influenciam as expectativas para os mercados globais.';
  const edition = { summary: answer.toUpperCase(), drivers: [], sections: [] };
  assert.ok(copiedPassage(edition, { answer }));
  edition.summary = 'Os juros americanos influenciam as expectativas.';
  assert.equal(copiedPassage(edition, { answer }), null);
});

test('assembly keeps source quotes and earnings dates instead of model-authored numbers or agenda', () => {
  const research = { markets: [{ name:'S&P 500 FUTUROS', value:6000, change:-0.39, unit:'%', context:'Futuros em queda.' }], earnings:[
    { date:'2026-12-07',company:'Toll Brothers',symbol:'TOL',timing:'após o fechamento',consensusEPS:'$4.88' },
    { date:'2026-12-08',company:'Synopsys',symbol:'SNPS',timing:'após o fechamento',consensusEPS:'$3.09' }
  ] };
  const edition = assembleFreeEdition({ summary:'Resumo',drivers:[{reason:'Juros',impact:'Contexto'}],movers:'Empresas',themes:'Temas',brazil:'Brasil',watch:'Acompanhar',
    earningsText:'Blue Origin EPS $4.88',markets:[{value:9999}],agenda:[{name:'Fed',officialDate:'2026-12-08'}] }, research, {iso:'2026-12-07',code:'261207',asOf:now.toISOString()});
  assert.equal(edition.markets[0].value, 6000);
  assert.equal(edition.markets[1].value, null);
  assert.deepEqual(edition.agenda, []);
  assert.match(edition.sections[0].content, /em queda de 0,39%/);
  assert.match(edition.sections[2].content, /07\/12\/2026: Toll Brothers \(TOL; após o fechamento; EPS esperado: \$4.88\)/);
  assert.match(edition.sections[2].content, /08\/12\/2026: Synopsys/);
  assert.doesNotMatch(edition.sections[2].content, /Blue Origin/);
});

test('free narrative does not turn a probability into a rate hike or a weekly theme into a release today', () => {
  const edition = { summary:'O CPI será divulgado.',drivers:[{reason:'Fed',impact:'Uma alta de 92,6% está prevista.'}],sections:[
    {name:'Market Pulse',content:'Futuros em queda de 0,39%.'}, {name:'Earnings Radar',content:'Previstos para 08/12/2026: Synopsys.'}
  ] };
  assert.equal(freeNarrativeIssues(edition).length,2);
  edition.summary='As expectativas para inflação e juros estão no radar.';
  edition.drivers[0].impact='Uma mudança nas expectativas de juros pode afetar ações de crescimento.';
  assert.deepEqual(freeNarrativeIssues(edition),[]);
  edition.summary='O Fed anunciará sua decisão hoje.';
  assert.equal(freeNarrativeIssues(edition).length,1);
});

test('copied Google answer keeps the file timestamp and links without network calls', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'psi-free-answer-'));
  t.after(() => { assert.equal(path.dirname(dir), path.resolve(os.tmpdir())); return fs.rm(dir, { recursive: true, force: true }); });
  const file = path.join(dir, 'answer.txt');
  await fs.writeFile(file, pack().research.answer + '\nhttps://example.com/a\nhttps://example.com/b');
  await fs.utimes(file, now, now);
  const result = await collectFreeResearch({ date: '2026-12-07', now, answerFile: file, fetchImpl: () => { throw Error('Network must not be used'); } });
  assert.equal(result.asOf, now.toISOString());
  assert.equal(result.collectionMode, 'copied-answer');
  assert.equal(result.research.sources.length, 2);
  await assert.rejects(collectFreeResearch({ date: '2026-12-07', now: new Date(+now + 5 * 3600000), answerFile: file }), /four hours/);
});

test('full free command needs no Ollama or AI API even with inherited paid settings', { timeout: 30000 }, async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'psi-free-pipeline-'));
  t.after(() => { assert.equal(path.dirname(dir), path.resolve(os.tmpdir())); return fs.rm(dir, { recursive: true, force: true }); });
  const date = madridDate();
  const code = date.slice(2).replaceAll('-', '');
  const research = { ...pack(), date, asOf: new Date().toISOString() };
  research.research.articles = [{ title:'Fed and inflation in focus',excerpt:'Investors monitor monetary policy expectations.',publishedAt:new Date().toISOString(),publisher:'Example',url:'https://example.com/market' }];
  research.research.earnings = [];
  research.research.markets = [];
  research.research.sources.push(...[1, 2, 3, 4, 5].map(i => ({ title: `Extra ${i}`, url: `https://example.com/extra-${i}` })));
  await fs.writeFile(path.join(dir, 'research.json'), JSON.stringify(research));
  const blocker = path.join(dir,'block-network.mjs');
  await fs.writeFile(blocker, "globalThis.fetch=async()=>{throw Error('Network forbidden in cached no-AI test')};");
  await fs.cp(fileURLToPath(new URL('../', import.meta.url)), path.join(dir, 'scripts'), { recursive: true, filter: src => !src.includes(`${path.sep}tests`) });
  const env = { ...process.env, EDITORIAL_PROVIDER: 'openai', OPENAI_API_KEY: 'must-not-use', BIGDATA_API_KEY: 'must-not-use', BIGDATA_PAID_RESEARCH_ENABLED: 'true',
    OLLAMA_URL:'http://127.0.0.1:1',OLLAMA_MODEL:'unavailable:cloud', EDITORIAL_RESEARCH_FILE:path.join(dir,'research.json'), EDITORIAL_TEST_DATE:'', NODE_OPTIONS:`--import ${pathToFileURL(blocker).href}` };
  delete env.EDITORIAL_OUTPUT_FILE; delete env.EDITORIAL_SYNTHETIC_TEST;
  let log = '';
  const status = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['scripts/run-free-morning.mjs'], { cwd: dir, env });
    child.stdout.on('data', data => { log += data; }); child.stderr.on('data', data => { log += data; });
    child.on('error', reject); child.on('exit', resolve);
  });
  assert.equal(status, 0, log);
  const edition = JSON.parse(await fs.readFile(path.join(dir, `editorial-audit/${code}-morning-preview.json`), 'utf8'));
  assert.equal(edition.title, 'WALL STREET ANTES DA ABERTURA');
  assert.match(edition.label, /Dados indicativos/);
  assert.equal(edition.sections.length, 6);
  assert.ok(edition.sections.every(s => Array.isArray(s.items)));
  assert.ok(edition.markets.every(m => m.value === '\u2014'));
  assert.equal(edition.researchAsOf, research.asOf);
  assert.equal(edition.sources.length, 7);
  assert.equal(edition.editorialMethod,'structured-no-ai');
});
