import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { madridDate } from './free-research.mjs';

const code = madridDate().slice(2).replaceAll('-', '');
const output = process.env.EDITORIAL_OUTPUT_FILE || `editorial-audit/${code}-morning-preview.json`;
const draft = `editorial-audit/${code}-morning-v2.json`;
const research = process.env.EDITORIAL_RESEARCH_FILE || `editorial-audit/${code}-free-research.json`;
const env = { ...process.env, EDITORIAL_PROVIDER: 'structured', EDITORIAL_RESEARCH_PROVIDER: 'free-web',
  BIGDATA_API_KEY: '', OPENAI_API_KEY: '', BIGDATA_PAID_RESEARCH_ENABLED: 'false',
  EDITORIAL_STRICT_QA: 'true', EDITORIAL_OUTPUT_FILE: draft };
if (env.EDITORIAL_TEST_DATE) throw Error('The free morning command generates current previews; use the generator directly for historical tests');
const run = (script, args = []) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [...process.execArgv, `scripts/${script}`, ...args], { env, stdio: 'inherit' });
  child.on('error', reject);
  child.on('exit', code => resolve(code === 0));
});
if (!await run('generate-editorial-v2.mjs', ['morning'])) throw Error('Free generation failed; no paid fallback');
if (!await run('validate-editorial.mjs', [draft])) throw Error('Editorial checks failed; draft preserved for review');
if (!await run('audit-free-edition.mjs', [draft, research])) throw Error('Free source checks failed; draft preserved for review');
if (!await run('check-live-edition.mjs', [draft, 'morning'])) throw Error('Live edition check failed');
await fs.mkdir(path.dirname(output), { recursive: true });
await fs.copyFile(draft, output);
if (!await run('format-morning-golden.mjs', [output])) throw Error('Presentation check failed');
console.log(`Morning Brief preview ready: ${output}. No publication and no paid API requests.`);
