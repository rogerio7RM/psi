# PrimeSphere Social — operação e recuperação
Atualizado em 08/12/2026. Autenticação dos dois canais GREEN e publicação real confirmada pelo operador nesta data.

## Arquitetura e decisão operacional
GitHub Actions é o orquestrador único: `.github/workflows/instagram-staging.yml` (PrimeSphere Social Pipeline). Dispara após deploy Cloudflare bem-sucedido, manualmente ou como fallback às 13:30 UTC de segunda a sexta (14:30 Madrid inverno, 15:30 verão). O fallback recusa edição antiga. Prepare → stage (8 PNGs, 1080×1350, QA aprovado, manifesto e R2) → jobs independentes instagram e facebook, ambos dependentes de prepare/stage, não um do outro. O job Facebook foi reativado no commit cd912e1.
Manter `AUTO_PUBLISH_ENABLED=false` no Wrangler e Cloudflare: controla somente o cron alternativo do Worker (16:00 Madrid), não o pipeline GitHub. Não ativar ambos. O job Instagram tem continue-on-error; conferir resultado e logs do canal, não apenas o estado geral do workflow. Não remover proteções de duplicidade. Force republish somente para correção explicitamente autorizada; manter desmarcado em operação normal e verificar eventual marcador .social-force-republish.

## Identificadores (não são credenciais)
| Item | Valor |
|---|---|
| Meta App | PrimeSphere Social |
| App ID | 1731902681836308 |
| Business ID | 28856703793953049 |
| Instagram | @portfoliointelligence |
| Instagram User ID | 17841477318455704 |
| Unified Login Configuration ID | 1558291909471258 |
| Facebook Page | PrimeSphere Portfolio Intelligence |
| Facebook Page ID | 1241098355763101 |
| Facebook System User | PrimeSphereFacebook (122100598059574620) |
| Worker | primesphere-intelligence |
| R2 | primesphere-instagram |

## Configuração
Em wrangler.json e Cloudflare Variables and Secrets:
- AUTO_PUBLISH_ENABLED=false
- INSTAGRAM_LOGIN_MODE=unified
- INSTAGRAM_USER_ID=17841477318455704
- FACEBOOK_PAGE_ID=1241098355763101
- Secrets Cloudflare: INSTAGRAM_ACCESS_TOKEN (System User do Instagram), FACEBOOK_PAGE_ACCESS_TOKEN (token da página, não o System User intermediário), PUBLISH_ADMIN_KEY (autorização interna).
- GitHub Actions secret PUBLISH_ADMIN_KEY deve corresponder ao Cloudflare.
- Instagram Unified Login usa graph.facebook.com/v27.0 e ID explícito; Facebook usa graph.facebook.com/v26.0 conforme src/worker/index.ts. Revisar versões quando necessário.
Nunca registrar tokens, app secret ou chaves internas em código, commits, screenshots ou logs. Tokens sem expiração programada podem ser revogados/invalidados. Os dois System User tokens foram validados com caducidade e acesso a dados Nunca; verificar separadamente a validade do Page Access Token.

## Recuperar Instagram
1. [Meta Developers](https://developers.facebook.com/apps/): PrimeSphere Social → Casos de uso → Administrar mensajes y contenido en Instagram → Personalizar → Unified Login.
2. Configuração General, System User Access Token, caducidade Nunca, ativo Instagram. Conta portfoliointelligence vinculada como Evaluador de Instagram; aceitar convite se pendente. Gerar token.
3. [Debugger](https://developers.facebook.com/tools/debug/accesstoken/): válido, app correta, instagram_basic e instagram_content_publish. Também foram concedidas instagram_manage_comments, instagram_manage_messages e public_profile.
4. [Graph API Explorer](https://developers.facebook.com/tools/explorer/): selecionar graph.facebook.com e colar token manualmente; GET 17841477318455704?fields=id,username; GET 17841477318455704/content_publishing_limit?fields=config,quota_usage.
5. Atualizar somente INSTAGRAM_ACCESS_TOKEN no Cloudflare, manter ID e login mode sincronizados no Wrangler. Salvar/deploy se necessário.

## Recuperar Facebook
1. Meta Developers → caso de uso Administrar todos los aspectos de tu página; permissões pages_manage_posts, pages_read_engagement e pages_show_list.
2. [Usuarios del sistema](https://business.facebook.com/settings/system-users?business_id=28856703793953049): PrimeSphereFacebook, Employee, página com acesso a conteúdo e app PrimeSphere Social atribuída (acesso total observado na configuração).
3. Gerar System User token com as três permissões acima; caducidade Nunca se disponível. Validar no Debugger.
4. Graph API Explorer, graph.facebook.com, colar System User token; GET 1241098355763101?fields=id,name,access_token. Copiar apenas o access_token retornado, validar como Page Token e atualizar FACEBOOK_PAGE_ACCESS_TOKEN no Cloudflare. Não modificar Instagram.

## Teste e operação
- [Authentication test](https://github.com/rogerio7RM/psi/actions/workflows/publisher-auth-test.yml): executar main; dois jobs independentes, somente GET. Ambos devem retornar HTTP 200, configured=true, authorized=true, idMatches=true; Facebook também tokenActsAsPage=true. Verifica estado da edição sem publicar.
- [Social Pipeline](https://github.com/rogerio7RM/psi/actions/workflows/instagram-staging.yml): executar manualmente main com edição YYYY-MM-DD correta e force_republish=false. Conferir QA, oito cards, logs de cada canal e IDs mediaId/postId ou motivo legítimo de duplicidade. Conferir posts nas contas reais.
- Se Facebook aparecer This job was skipped, verificar condições e dependências do job (em 08/12/2026 a causa era if: false, removido). Não renovar token sem diagnóstico.
- Se autenticação falhar, verificar token, domínio, ID, escopos e deploy; se publicação falhar após autenticação GREEN, consultar logs de upload/publicação. Não repetir publicação de canal bem-sucedido.
- Manter o GitHub como único agendador; monitorar os dois jobs separadamente. Esta documentação não altera código, agendamentos nem credenciais.
