import fs from 'node:fs';
import { changeUnit, parseMarketChange } from './market-change.mjs';

// Bigdata's supplied research answer is the sole factual authority; no external lookups.
const [,,editionPath,researchPath]=process.argv;
if(!editionPath||!researchPath) throw Error('Usage: node scripts/audit-bigdata-edition.mjs <edition.json> <research.json>');
const x=JSON.parse(fs.readFileSync(editionPath,'utf8').replace(/^\uFEFF/,''));
if(!Array.isArray(x.markets)||x.markets.length<4||!Array.isArray(x.drivers)||x.drivers.length!==3||!Array.isArray(x.sections)||x.sections.length!==6||!Array.isArray(x.agenda)||!Array.isArray(x.sources)||x.sources.length<2){console.error('Bigdata audit: incomplete Editorial V2 structure');process.exit(1);}
const archive=JSON.parse(fs.readFileSync(researchPath,'utf8'));
const r=archive.research?.answer?archive.research:archive;
if(typeof r.answer!=='string'||r.answer.length<100) throw Error('Bigdata audit: missing research answer');
const iso='20'+x.date.slice(0,2)+'-'+x.date.slice(2,4)+'-'+x.date.slice(4);
if(archive.date&&archive.date!==iso) throw Error('Bigdata audit: research date mismatch');
if(archive.kind&&archive.kind!==x.kind) throw Error('Bigdata audit: research kind mismatch');
const errors=[],fail=s=>errors.push(s);
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const number=s=>Number(String(s).replace(/[$%~+\s]/g,'').replace(/,/g,''));
const parts=r.answer.split(/^\*\*(.+?)\*\*\s*$/m);
const section=name=>{for(let i=1;i<parts.length;i+=2)if(normalize(parts[i]).includes(normalize(name)))return parts[i+1]||'';return '';};
const snapshot=section('US Market Snapshot');
if(!snapshot) console.warn('Bigdata audit warning: structured US Market Snapshot not found; market figures cannot be independently cross-checked');
const assets=[];
const cellsOf=line=>line.trim().replace(/^\|/,'').replace(/\|$/,'').split('|').map(s=>s.replace(/\*\*/g,'').trim());
const parseNumber=s=>{
 const t=String(s??'').trim().replace(/^[~≈]\s*/,'').replace(/^[+$]/,'').replace(/%$/,'').replace(/,/g,'').trim();
 return /^-?\d+(?:\.\d+)?$/.test(t)?Number(t):NaN;
};
let columns=null;
for(const line of snapshot.split('\n')){
 if(!line.trim().startsWith('|'))continue;
 const cells=cellsOf(line), h=cells.map(normalize);
 if(h.every(v=>/^:?-+:?$/.test(v)))continue;
 const name=h.findIndex(v=>/^(asset|instrument|index|market|ticker|symbol)(\b|$)/.test(v));
 const change=h.findIndex(v=>/(change|variation|return|chg|variacao|performance)/.test(v)&&!/absolute/.test(v)&&(!/\bpoints\b/.test(v)||/\bbasis points\b/.test(v)));
 const value=h.findIndex(v=>/(price|value|level|quote|yield|last|close|cotacao)/.test(v)&&!/(change|variation|return|chg|variacao|performance|previous|prior)/.test(v));
 if(name>=0&&(change>=0||value>=0)){columns={name,change,value,changeHeading:cells[change]};continue;}
 if(!columns)continue;
 const a={name:cells[columns.name],value:parseNumber(cells[columns.value]),change:parseMarketChange(cells[columns.change]),changeUnit:changeUnit(columns.changeHeading+' '+cells[columns.change])};
 if(a.name&&(Number.isFinite(a.value)||Number.isFinite(a.change)))assets.push(a);
}
const key=name=>{
 const n=normalize(name);
 if(n.includes('nasdaq'))return 'nasdaq';
 if(n.includes('s&p'))return 'sp';
 if(n.includes('dow'))return 'dow';
 if(n.includes('russell'))return 'russell';
 if(n.includes('vix'))return 'vix';
 if(n.includes('treasury')||n.includes('10y'))return 'treasury';
 if(n.includes('wti')||n.includes('petroleo'))return 'oil';
 if(n.includes('gold')||n.includes('ouro'))return 'gold';
 if(n.includes('bitcoin')||n.includes('btc'))return 'bitcoin';
 if(n.includes('usd/brl'))return 'fx';
 return null;
};
for(const [i,m] of (x.markets||[]).entries()){
 const instrument=key(m.name),future=/futur/i.test(normalize(m.name));
 const a=assets.find(v=>key(v.name)===instrument&&/futur/i.test(v.name)===future);
 if(!a){console.warn('Bigdata audit warning: markets['+i+'] instrument not matched in structured snapshot: '+m.name);continue;}
 if(typeof m.change==='number'&&!Number.isFinite(a.change))fail('markets['+i+'] '+m.name+' change unavailable in source table');
 if(typeof m.change==='number'&&Number.isFinite(a.change)&&changeUnit(m.unit)!==a.changeUnit)fail('markets['+i+'] '+m.name+' change unit '+changeUnit(m.unit)+' vs Bigdata '+a.changeUnit);
 if(typeof m.value==='number'&&!Number.isFinite(a.value))fail('markets['+i+'] '+m.name+' quote unavailable in source table');
 if(typeof m.change==='number'&&Number.isFinite(a.change)&&Math.abs(m.change-a.change)>0.011)fail('markets['+i+'] '+m.name+' change '+m.change+' vs Bigdata '+a.change);
 if(typeof m.value==='number'&&Number.isFinite(a.value)&&Math.abs(m.value-a.value)>Math.max(0.02,Math.abs(a.value)*0.00015))fail('markets['+i+'] '+m.name+' value '+m.value+' vs Bigdata '+a.value);
}
const prose=[x.summary,...(x.sections||[]).map(s=>s.content),...(x.drivers||[]).map(d=>d.impact)].join('\n');
for(const [label,instrument,pattern] of [
 ['ouro','gold',/\bouro\b/gi],
 ['petróleo','oil',/\bpetr[oó]leo\b/gi],
 ['bitcoin','bitcoin',/\bbitcoin\b/gi]
]){
 const a=assets.find(v=>key(v.name)===instrument&&!/futur/i.test(v.name))||assets.find(v=>key(v.name)===instrument);
 if(!a||!Number.isFinite(a.change))continue;
 for(const match of prose.matchAll(pattern)){
  // Bind the first movement to this asset only. A greedy match can include
  // "ouro avançou 0,40% e o USD/BRL recuou" and blame gold for the FX decline.
  const tail=prose.slice(match.index+match[0].length);
  const boundary=tail.search(/[.;!?\n]|\b(?:ouro|gold|petr[oó]leo|WTI|bitcoin|BTC|USD\/BRL|USDBRL|S&P\s*500|Nasdaq(?:-100)?|Dow(?: Jones)?|Russell\s*2000|VIX|Treasury)\b/i);
  const scope=(boundary>=0?tail.slice(0,boundary):tail).slice(0,55);
  const movement=normalize(scope.match(/\b(?:caiu|caindo|recuou|recuando|queda|baixa|subiu|subindo|avan[cç]ou|alta)\b/i)?.[0]);
  if(a.change>0&&/^(caiu|caindo|recuou|recuando|queda|baixa)$/.test(movement))fail(label+' described as falling; Bigdata '+a.change+'%');
  if(a.change<0&&/^(subiu|subindo|avancou|alta)$/.test(movement))fail(label+' described as rising; Bigdata '+a.change+'%');
 }
}
const earnings=section('Corporate Calendar/Earnings');
for(const line of earnings.split('\n')){
 if(!line.startsWith('|')||/^\|\s*(Company|---)/i.test(line))continue;
 const cells=line.split('|').slice(1,-1).map(s=>s.replace(/\*\*/g,'').trim());
 if(cells.length<5||!/post.close|pre.market|scheduled|upcoming/i.test(cells[4]))continue;
 const ticker=cells[1].replace(/[^A-Z0-9.-]/gi,'');
 if(!ticker)continue;
 const re=new RegExp('\\b'+ticker+'\\b.{0,85}\\b(?:divulgou|divulgaram|divulgados|apresentou resultados|reportou resultados)\\b|\\b(?:divulgou|divulgaram|divulgados|apresentou resultados|reportou resultados)\\b.{0,85}\\b'+ticker+'\\b','i');
 if(re.test(prose))fail(ticker+' described as released; Bigdata says '+cells[4]);
}
const sourceUrls=[...new Set((r.sources||[]).map(s=>{
 if(typeof s==='string')return s;
 const embedded=typeof s?.content==='string'?s.content.match(/\]\((https?:\/\/[^)]+)\)/)?.[1]:'';
 return s?.action?.url||s?.url||embedded||'';
}).filter(s=>/^https?:\/\//.test(s)))];
if(sourceUrls.length<2)console.warn('Bigdata audit warning: fewer than two parseable Bigdata source URLs; source references retained');
for(const s of x.sources||[]){
 const u=String(s).match(/https?:\/\/[^\s<>"']+/)?.[0]?.replace(/[),.;]+$/,'');
 if(!u){console.warn('Bigdata audit warning: source reference without parseable URL');continue;}
 if(sourceUrls.length && !sourceUrls.includes(u) && !r.answer.includes(u))fail('source URL not in Bigdata pack: '+u);
}
if(errors.length){for(const e of [...new Set(errors)])console.error('Bigdata audit: '+e);process.exitCode=1;}
else console.log('Bigdata factual audit completed: '+x.date+'; '+assets.length+' structured reference market instruments; unmatched claims remain unverified; no external lookups');
