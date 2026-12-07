import fs from 'node:fs/promises';
import path from 'node:path';
import { collectFreeResearch, madridDate } from './free-research.mjs';

const date = madridDate();
const file = process.argv[2] || `editorial-audit/${date.slice(2).replaceAll('-', '')}-free-research.json`;
const pack = await collectFreeResearch({ date, answerFile: process.env.EDITORIAL_GOOGLE_ANSWER_FILE });
await fs.mkdir(path.dirname(file), { recursive: true });
await fs.writeFile(file, JSON.stringify(pack, null, 2) + '\n');
console.log(`Free research saved: ${file}; ${pack.research.sources.length} sources; no paid APIs`);
console.log(`Google question: ${pack.question}`);
