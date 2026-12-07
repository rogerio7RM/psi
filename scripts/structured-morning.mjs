// Original editorial templates combine collected facts with clearly conditional
// context. No headline/article is copied and no language model is called.
export function buildFreeDraft(research) {
  if(!Array.isArray(research.articles) && !Array.isArray(research.markets) && !Array.isArray(research.earnings)) throw Error('Structured Morning Brief requires automatic collection or structured research; pasted prose is not interpreted without AI');
  const markets = (research.markets || []).filter(m=>Number.isFinite(m.change));
  const up = markets.filter(m=>m.change>0).length;
  const down = markets.filter(m=>m.change<0).length;
  const strongest = [...markets].sort((a,b)=>Math.abs(b.change)-Math.abs(a.change))[0];
  const tone = !markets.length ? 'O foco antes da abertura está na reação às notícias e nas perspectivas de lucro.'
    : down>up ? 'As quedas predominam entre os contratos futuros acompanhados no recorte da manhã.'
    : up>down ? 'As altas predominam entre os contratos futuros acompanhados no recorte da manhã.'
    : 'Os contratos futuros acompanhados apresentam um quadro dividido no recorte da manhã.';
  const movement = strongest
    ? `${strongest.name} apresenta ${strongest.change<0?'queda':strongest.change>0?'alta':'estabilidade'} e o movimento mais intenso entre os contratos acompanhados.`
    : 'A comparação entre os principais futuros ajuda a distinguir um movimento amplo de uma mudança concentrada em poucos setores.';
  const companies = [...new Set((research.earnings || []).map(e=>`${e.company.trim()} (${e.symbol})`))].slice(0,3);
  const calendar = companies.length
    ? `O radar corporativo destaca ${companies.join(', ')}. Receitas, margens e projeções dessas companhias podem alterar a percepção sobre a evolução dos lucros.`
    : 'A evolução de receitas, margens e projeções das companhias merece atenção. É importante distinguir expectativas de lucro dos números efetivamente apresentados.';
  const news = (research.articles || []).map(a=>`${a.title} ${a.excerpt}`).join(' ');
  const names = [
    ['Tesla',/\bTesla\b/i],['Nvidia',/\bNvidia\b/i],['Apple',/\bApple\b/i],
    ['Microsoft',/\bMicrosoft\b/i],['Amazon',/\bAmazon\b/i],['Alphabet',/\bAlphabet\b/i],
    ['Meta',/\bMeta\b/i],['Broadcom',/\bBroadcom\b/i],['AMD',/\bAMD\b/],['Snowflake',/\bSnowflake\b/i]
  ].filter(([,pattern])=>pattern.test(news)).map(([name])=>name).slice(0,4);
  const rates = /\bFed\b|interest rates|inflation|Treasury|juros|infla[cç][aã]o/i.test(news);
  const energy = /\boil\b|\bcrude\b|OPEC|petr[oó]leo/i.test(news);
  const themes = rates
    ? 'Juros e inflação aparecem entre os temas do noticiário. Mudanças nas expectativas para a política monetária podem afetar o custo de capital e a avaliação de empresas de crescimento; o efeito sobre as ações depende também das perspectivas de lucro.'
    : energy ? 'Energia aparece entre os temas do noticiário. Mudanças no petróleo podem afetar custos de produção, expectativas de inflação e margens, com efeitos distintos entre produtores e consumidores de energia.'
    : 'O comportamento dos futuros e as perspectivas de lucro orientam a leitura do início do pregão. A concentração de um movimento em poucos nomes merece ser distinguida de uma mudança mais ampla no apetite por risco.';
  return {
    summary:`${tone} ${strongest?`O movimento mais intenso aparece em ${strongest.name}. `:''}${companies.length?`O calendário corporativo coloca ${companies.slice(0,2).join(' e ')} no radar. `:''}Até a abertura, a reação às notícias e às perspectivas de lucro pode mudar o quadro.`,
    drivers:[
      {reason:'Direção dos futuros',impact:`${movement} A comparação entre os contratos ajuda a avaliar a amplitude do movimento, sem antecipar o resultado do pregão à vista.`},
      {reason:'Balanços e perspectivas de lucro',impact:calendar},
      {reason:rates?'Juros e inflação':energy?'Energia e custos':'Amplitude do movimento',impact:themes}
    ],
    movers:names.length
      ? `${names.join(', ')} aparecem no noticiário acompanhado. Notícias dessas empresas podem concentrar atenção em seus setores. A reação merece ser acompanhada em conjunto com o comportamento dos futuros e das demais companhias do segmento.`
      : 'As notícias corporativas podem produzir movimentos distintos entre empresas do mesmo setor. A leitura do pré-mercado exige separar a reação a fatos específicos de uma mudança geral no apetite por risco.',
    themes,
    brazil:'Para o investidor brasileiro, juros americanos e dólar influenciam tanto a avaliação dos ativos quanto a conversão de retornos para reais. Uma mudança nesses fatores pode ampliar ou reduzir o efeito do desempenho das ações, conforme a exposição cambial da carteira.',
    watch:`Observar se o movimento dos futuros ganha amplitude e como as notícias afetam os setores na abertura. ${companies.length?`No radar corporativo, ${companies.slice(0,2).join(' e ')} ajudam a acompanhar as expectativas de lucro. `:''}As datas e as janelas dos balanços estão separadas no Earnings Radar; o calendário não comprova divulgação efetiva.`,
    earningsText:'As divulgações corporativas merecem acompanhamento pela evolução de receitas, margens e projeções. Cada anúncio deve ser distinguido das estimativas que o antecedem, sem presumir ausência de eventos quando não houver uma data identificada.'
  };
}
