import fs from 'node:fs';
import { copiedPassage, sourceUrl, validateFreeResearch } from './free-research.mjs';
import { freeNarrativeIssues } from './free-edition.mjs';

const [editionPath, researchPath] = process.argv.slice(2);
if (!editionPath || !researchPath) throw Error('Usage: audit-free-edition.mjs <edition.json> <research.json>');
const edition = JSON.parse(fs.readFileSync(editionPath, 'utf8'));
const pack = JSON.parse(fs.readFileSync(researchPath, 'utf8'));
const date = '20' + edition.date.slice(0, 2) + '-' + edition.date.slice(2, 4) + '-' + edition.date.slice(4);
validateFreeResearch(pack, { date });
if (edition.kind !== 'morning') throw Error('Free audit is for Morning Brief only');
const allowed = new Set(pack.research.sources.map(s => sourceUrl(typeof s === 'string' ? s : s.url)));
for (const ref of edition.sources || []) {
  const url = sourceUrl(ref.match(/https?:\/\/\S+/)?.[0]);
  if (!url || !allowed.has(url)) throw Error('Edition cites a link absent from collected research');
}
const copied = copiedPassage(edition, pack.research);
if (copied) throw Error(`Rewrite long verbatim passage: ${copied}`);
const issues = freeNarrativeIssues(edition);
if(issues.length) throw Error(issues.join('\n'));
console.log('Free editorial audit passed: fresh research, source links and no long verbatim passages. Numerical values are indicative, not independently verified.');
