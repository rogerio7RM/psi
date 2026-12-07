export function freeNarrativeIssues(edition) {
  const fields = [['summary',edition.summary], ...edition.drivers.flatMap((d,i)=>[[`drivers[${i}].reason`,d.reason],[`drivers[${i}].impact`,d.impact]]),
    ...edition.sections.filter(s=>!['Market Pulse','Earnings Radar'].includes(s.name)).map(s=>[s.name,s.content])];
  const errors = [];
  for (const [name,text] of fields) {
    const normalized = String(text).normalize('NFD').replace(/\p{M}/gu,'');
    if (/\d[\d.,]*\s*%/.test(text)) errors.push(`${name}: use análise qualitativa, sem percentuais; números ficam em Market Pulse/Earnings Radar.`);
    if (/\b(?:anunciara|anunciarao|divulgara|divulgarao|sera divulgad[oa]|serao divulgad[oa]s|previstos? para|previstas? para)\b/i.test(normalized)) errors.push(`${name}: não anuncie datas/divulgações na análise; descreva expectativas, pois a agenda e o Earnings Radar são montados separadamente.`);
  }
  return errors;
}

export function assembleFreeEdition(draft, research, { iso, code, asOf }) {
  const displayDate = date => date.split('-').reverse().join('/');
  const number = value => value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const names = ['S&P 500 FUTUROS','NASDAQ-100 FUTUROS','DOW JONES FUTUROS','RUSSELL 2000 FUTUROS'];
  const available = Array.isArray(research.markets) ? research.markets : [];
  const markets = names.map(name => available.find(m=>m.name===name) || {name,value:null,change:null,unit:'%',context:'Acompanhar o comportamento dos futuros antes da abertura.'});
  const movements = markets.filter(m=>Number.isFinite(m.change)).map(m=>`${m.name} ${m.change===0?'estáveis em':m.change>0?'em alta de':'em queda de'} ${number(Math.abs(m.change))}%`);
  const time = new Intl.DateTimeFormat('pt-BR',{timeZone:'Europe/Madrid',hour:'2-digit',minute:'2-digit'}).format(new Date(asOf));
  const pulse = movements.length
    ? `No recorte coletado em ${displayDate(iso)}, às ${time} de Madrid, os contratos indicavam: ${movements.join('; ')}. São variações aproximadas de futuros, sujeitas a mudanças antes da abertura do mercado à vista.`
    : 'O comportamento dos futuros antes da abertura ajuda a avaliar o apetite por risco. Juros, notícias corporativas e expectativas econômicas podem alterar esse quadro até o início do pregão à vista.';
  let earnings = draft.earningsText;
  if (Array.isArray(research.earnings)) {
    const dates = [...new Set(research.earnings.map(e=>e.date))].sort();
    earnings = dates.map(date => {
      const entries = research.earnings.filter(e=>e.date===date).slice(0,3);
      return `Previstos para ${displayDate(date)}: ` + entries.map(e=>`${e.company.trim()} (${e.symbol}; ${e.timing}${e.consensusEPS && e.consensusEPS!=='Não disponível'?`; EPS esperado: ${e.consensusEPS}`:''})`).join('; ') + '.';
    }).join(' ');
    earnings += earnings ? ' As datas são previsões do calendário; a inclusão nesta lista não confirma que o resultado já foi divulgado.'
      : 'As divulgações corporativas merecem acompanhamento pela evolução de receitas, margens e projeções. O calendário pode mudar, e cada anúncio deve ser distinguido das estimativas que o antecedem.';
  }
  return { schemaVersion:2,date:code,kind:'morning',label:'Morning Brief',title:'WALL STREET ANTES DA ABERTURA',updatedAtMadrid:new Date().toISOString(),summary:draft.summary,
    markets,drivers:draft.drivers.map((d,i)=>({...d,number:i+1})),
    sections:[['Market Pulse',pulse],['Premarket Movers',draft.movers],['Earnings Radar',earnings],['Market Themes',draft.themes],['Brasil → EUA',draft.brazil],['O que observar hoje',draft.watch]].map(([name,content])=>({name,content})),
    agenda:research.agenda || [],sources:[] };
}
