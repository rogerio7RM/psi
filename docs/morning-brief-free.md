# Morning Brief automático, sem Ollama e sem APIs de IA

O fluxo usa fontes públicas e textos próprios estruturados. Não depende de Ollama, de modelo de linguagem, de chave do Bigdata ou de API do Google/OpenAI. O custo de APIs é zero; a execução usa o computador e a conexão já existentes. Não há fallback pago.

## Gerar uma prévia

No projeto ativo, com Node 22.23+ e as dependências já instaladas:

```powershell
Set-Location C:\PrimeSphere\actions-runner\_work\psi\psi
npm.cmd run morning:free
```

O resultado fica em `editorial-audit/YYMMDD-morning-preview.json`, no formato Golden usado pelo site. O comando local **não publica**. Também preserva a pesquisa original e o JSON V2 anterior à formatação. A pasta está no `.gitignore`.

Para executar apenas a coleta:

```powershell
npm.cmd run research:free
```

## O que é coletado

- Notícias recentes do Google News, CNBC e Yahoo Finance, com nomes, links e horários.
- Futuros de S&P 500, Nasdaq-100, Dow Jones e Russell 2000, quando disponíveis no Yahoo Finance.
- Balanços previstos para hoje e amanhã no calendário público do Nasdaq, incluindo janela e EPS esperado quando informado.

A pergunta e as datas da pesquisa ficam registradas no arquivo. A coleta usa feeds e endpoints públicos; não captura a resposta de IA de google.com. AI Overviews não aparecem em toda busca, conforme a [documentação do Google](https://support.google.com/websearch/answer/14901683?hl=en).

## Como o texto é composto

O código identifica a direção dos futuros, o contrato com maior variação, os nomes no calendário e temas presentes nas notícias. Esses dados alimentam frases originais em português, sem copiar matérias ou apenas trocar palavras de uma resposta alheia.

São mantidos o resumo, os mercados, três destaques, as seis seções habituais e a agenda. As fontes ficam registradas nos arquivos internos, sem lista visível no Morning Brief. Earnings Radar separa hoje e amanhã. A edição recebe o rótulo “Dados indicativos”. Os comentários sobre possíveis impactos usam linguagem condicional.

O texto é mais padronizado e tem menos interpretação que uma análise escrita por uma pessoa ou uma IA. A lista de empresas reconhecidas nas notícias é limitada; presença no noticiário não é usada como prova de alta ou queda da ação. O calendário informa previsão, não confirmação de resultado publicado.

A agenda estruturada só recebe eventos fornecidos em `research.agenda`; horários soltos em manchetes não viram compromissos. Cotações ausentes aparecem como “—”. Sem interpretação por IA, um texto livre copiado do Google não substitui os campos estruturados necessários para gerar este boletim automático.

## Checagens

O fluxo aceita arredondamentos e não exige a antiga conferência numérica do Bigdata. Mantém estrutura, atualidade, sinais coerentes, distinção entre futuros e mercado à vista, datas da agenda e links presentes na pesquisa. Notícias com mais de 36 horas são descartadas. Pesquisas reutilizadas devem ser do mesmo dia e ter até quatro horas.

Uma checagem de sequências de 18 palavras ajuda a detectar cópias literais longas. Ela não é uma certificação de originalidade absoluta. Se uma checagem falhar, o arquivo fica disponível para inspeção e não é publicado; não há nova rodada de IA nem contratação automática de outro serviço.

Para reutilizar uma pesquisa estruturada do mesmo dia:

```powershell
$env:EDITORIAL_RESEARCH_FILE = 'editorial-audit/YYMMDD-free-research.json'
npm.cmd run morning:free
Remove-Item Env:EDITORIAL_RESEARCH_FILE
```

Substitua `YYMMDD` pela data real. O recorte original das fontes é preservado, separadamente do horário de geração do texto.

## Automação e testes

`morning-brief-auto-website.yml` usa este comando no runner Windows, com agendamento todos os dias às **10:00 de Madrid**, incluindo sábados e domingos. O fuso `Europe/Madrid` ajusta automaticamente verão e inverno:

```yaml
on:
  schedule:
    - cron: '0 10 * * *'
      timezone: 'Europe/Madrid'
```

Após os checks, copia a prévia para as edições, faz o build e segue o processo existente de commit e deploy. Nos dias sem negociação, cotações antigas não são tratadas como atuais; dados podem ficar indisponíveis. O GitHub pode atrasar o início de uma execução, e a publicação acontece depois da geração e do deploy. O horário não é uma garantia de publicação pontual. Consulte a [documentação de agendamentos do GitHub](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

Para ativar:

1. Envie todas as alterações deste fluxo gratuito para a branch `main` do repositório, incluindo scripts novos, workflows, `package.json` e o componente de apresentação. O agendamento usa a versão do GitHub, não os arquivos locais.
2. Deixe o computador ligado, conectado à internet e sem suspensão, com o runner em execução. Ollama não precisa estar instalado ou aberto. Para iniciar o runner existente, execute em PowerShell e mantenha essa janela aberta:

   ```powershell
   Set-Location C:\PrimeSphere\actions-runner
   .\run.cmd
   ```

3. Em [GitHub Actions — Morning Brief](https://github.com/rogerio7RM/psi/actions/workflows/morning-brief-auto-website.yml), confirme que o workflow está habilitado. O botão **Run workflow** permite testar manualmente; ele gera e publica uma edição.

Depois de reiniciar o Windows, inicie o runner novamente caso ele ainda não tenha sido configurado como serviço ou tarefa de inicialização. Para gerar somente uma prévia local, use `npm.cmd run morning:free` no projeto, como indicado no início deste documento.

O workflow pago antigo `tarefa-1-v2.yml` não tem mais agendamento nem chamadas pagas. O dry-run histórico com Ollama ficou exclusivamente manual e não faz parte deste fluxo. O After Market está pausado desde 08/12/2026: o agendamento de `tarefa-3-v2.yml` foi removido e só resta a execução manual.

Estas alterações só passam a valer no GitHub depois que os arquivos forem enviados ao repositório.

```powershell
npm.cmd run test:editorial
npm.cmd run check
```

Os testes incluem execução completa com rede bloqueada e Ollama indisponível, usando pesquisa salva. Também cobrem fontes fora do ar, notícias antigas, datas, balanços de amanhã, cotações ausentes e preservação do formato. `check` verifica tipos, build e deploy simulado, sem publicar.
