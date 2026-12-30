# Conferência da spec (tarefa 28)

Provas rodadas nesta tarefa, na ponta de `ticket/28`: U = `npx vitest run` (arquivo em tests/unit); W = `npm run test:workflow`; N = `npm run test:usage` na versão compilada, pc e cel (arquivo em tests/usage; registro em `.scratch/logs/t28-full.log`: 510 cenários, 494 passaram, 12 pulados, 4 falharam por um defeito no título do Financeiro, consertado e repassado em `t28-final.log`: 106 passaram, 3 pulados e 1 falhou por comparação errada no próprio teste, corrigida e repassada em `t28-menu.log`; mapa sem chave e avisos sem push em `t28-nomap.log` e `t28-nopush.log`; `completo` de novo em `t28-completo.log`; texto a 200% na ficha e no Painel, consertado depois, em `t28-green.log`: 40 passaram).
"feito" = há teste que passou agora. Nada foi provado contra serviço real nem em aparelho real.

## Histórias

| # | Necessidade | Estado | Prova |
|---|---|---|---|
| 1 | Quantidade configurada todos os dias | feito (fontes simuladas) | W prospecting.integration "the hourly job delivers ten ... fifteen" |
| 2 | Demora da fonte não perde o dia | feito | U prospecting-daily-fill "a slow first Foursquare answer is tried again" |
| 3 | Continua em outras cidades | feito | U prospecting-daily-fill "a city that ran out ... continues" |
| 4 | Cidades escolhidas primeiro | feito | U prospecting-daily-fill "with several chosen cities the others complete the list" |
| 5 | Mais dados primeiro | feito | U daily-list "puts what can be approached first" |
| 6 | Só telefone e endereço no fim | feito | U prospecting-daily-fill "well documented companies come before..." |
| 7 | Fonte paga só completa o que falta | feito na rotina | W "ten companies from Foursquare end the day without a paid search" |
| 8 | Nicho sem categoria (advocacia) | feito | U prospecting-daily-fill "a niche found by the company name counts" |
| 9 | Lista incompleta retomada no dia | feito | U prospecting-recovery "also when the hourly job arrives late", "and not twice within the same half hour" |
| 10 | Fonte falhou ou acabaram | feito | U prospecting-daily-fill "an unavailable source is told apart"; N darwin "faltas, cada motivo" |
| 11 | Pesquisa interrompida reinicia | feito | U prospecting-recovery "is started again after 30 minutes" |
| 12 | Problema numa empresa não atrasa as outras | feito | U organizations-parallel "a company that fails or never answers does not hold back" |
| 13 | Descartar resultado de qualquer fonte | feito | U research-dismissed-companies "nor with another identifier" |
| 14 | Pedido no chat roda com rotina desligada | feito | U daily-plan "runs a request on its day with the daily research turned off" |
| 15 | Sugestões e buscas recentes | feito | U niche-suggestions; N pesquisa |
| 16 | Empresas no mapa | feito (chave e imagens simuladas) | N mapa "alternar, agrupar, tocar e abordar" |
| 17 | Abrir na lista do que fazer | feito | N hoje "abre na fila, filtra e cabe na tela" |
| 18 | Mais urgente primeiro | feito | U today "orders meetings of today, late work..." |
| 19 | Por que está na lista | feito | U today "shows a company once, led by its most urgent reason" |
| 20 | WhatsApp e ligação da lista | feito | N hoje; N contato |
| 21 | Concluir ou adiar com um toque | **parcial** | N hoje "conclui e adia sem abrir a ficha, com Desfazer quando dá". Concluir tarefa/retorno não tem Desfazer; regra de adiar retorno de colega é decisão aberta do dono |
| 22 | Clientes sem contato há 30 dias | feito | U today e today-queue ("quiet clients") |
| 23 | Minhas / Da equipe | feito | U today "\"Minhas\" leads...", "\"Da equipe\" is everything" |
| 24 | Sugestão quando a lista acaba | feito | N hoje "sem nada a fazer, sugere o próximo passo" |
| 25 | Painel no menu com os números | feito | N hoje "o Painel tem endereço próprio"; N painel |
| 26 | "Como foi?" ao voltar | feito (volta simulada) | N contato "como foi: volta do WhatsApp..." |
| 27 | Três respostas | feito | N contato; U contact-outcome |
| 28 | Próxima ação sozinha | feito | U contact-outcome "\"Sem resposta\" schedules two business days ahead" |
| 29 | Escolher o dia | feito | U contact-outcome "\"Ligar depois\" uses the chosen São Paulo date" |
| 30 | Anotação opcional | feito | N contato ("Data e anotação (opcional)") |
| 31 | Ignorar a pergunta | feito | N contato "só depois de sair ... pode ser dispensada" |
| 32 | Desfazer registro | feito | N contato; U contact-outcome "puts ... back exactly" |
| 33 | Cadência em recém-abordada | feito | U cadence "accepts a company whose first approach was just registered" |
| 34 | Concluir em lote avança a cadência | feito | U cadence (caso "in bulk") |
| 35 | Contatos seguintes não contam | feito | U approach-events "later contacts and re-entries do not count again" |
| 36 | Arrastar entre etapas | feito | N funil "arrastar move, Desfazer volta e Esc cancela" |
| 37 | Mover sem arrastar | feito | N funil "mover pelo menu e pelo teclado" |
| 38 | Próxima ação, valor, responsável, dias no cartão | feito | U crm-card; N funil |
| 39 | Desfazer mudança de etapa | feito | N funil "arrastar move, Desfazer volta"; N ficha |
| 40 | Todas as etapas sem rolagem confusa | feito (computador em grade; no celular desliza uma coluna por vez) | N funil "passar o dedo rola o funil" |
| 41 | Ficha em janela central, organizada | feito | N crm "ficha da empresa, aba por aba" |
| 42 | Contato e próxima ação no alto | feito | N ficha "o essencial no alto" |
| 43 | Apagar histórico separado, com confirmação | feito | N fluxos "devolver para a pesquisa: cancelar, falhar e confirmar" |
| 44 | Motivo ao descartar | feito | N ficha "descartar em um toque ... com motivo" |
| 45 | Motivos somados | feito | N relatorios "perdas, previsão e valores grandes" |
| 46 | Mensagens por nicho preenchidas | feito | N mensagens "escolhe a mensagem preenchida" |
| 47 | Criar e editar mensagens | feito | N mensagens "cria a mensagem do nicho"; U message-templates |
| 48 | Reuniões em Brasília | feito | N ficha "a reunião é sempre em horário de Brasília" |
| 49 | Botão "Fazer proposta" | feito | N proposta "do botão na ficha ao PDF" |
| 50 | Preço só naquela proposta | feito | U proposals "an adjusted price and a quantity count only there" |
| 51 | PDF com emojis | feito | U proposal-pdf "emoji and symbols ... never an error" |
| 52 | Link da proposta | feito | N link "cria, manda, mostra a abertura" |
| 53 | Página simples para o cliente | feito | N link; U proposal-public |
| 54 | WhatsApp pela proposta | feito | N link "o dono preenche em Configurações" |
| 55 | Baixar PDF pelo link | feito | N completo; U proposal-public "baixa sem sessão" |
| 56 | PDF e link com a marca | feito | N link "nome, logo e cores da empresa" |
| 57 | Saber quando foi aberta | feito | N link "mostra a abertura" |
| 58 | Desligar link | feito | N link "desliga e desfaz" |
| 59 | Mensagem de link vencido | feito | U proposal-link "inexistente ... vencido e desligado respondem igual"; a página mostra a frase com orientação (N aparencia "proposta indisponível") |
| 60 | Cores e logo no cadastro | feito | N marca "cores e logo são opcionais" |
| 61 | Prévia | feito | N marca "escolher, salvar e ver a marca"; U brand-colors "the preview uses the same surfaces" |
| 62 | Mudar depois | feito | N marca |
| 63 | Voltar ao padrão | feito | U company-brand "going back to the default clears everything" |
| 64 | Legível com qualquer cor | feito | U brand-colors (4,5) |
| 65 | Cores fixas de aviso | feito | U theme "success does not follow the brand colour" |
| 66 | Preto padrão, claro opcional | feito | N base "a escolha fica no aparelho"; U theme |
| 67 | Legível e fácil de tocar | feito | N auditoria de todas as capturas (ver relatório) |
| 68 | Uma ação principal, resto em menus | feito (julgamento visual) | capturas `.scratch/capturas/28/` — depende da sua aprovação |
| 69 | Todas as funções continuam | **parcial** | N fluxos, completo e demais áreas; não há inventário que prove função por função. A barra de rolagem no alto do funil deu lugar ao novo desenho |
| 70 | Nada cobre botões | feito, com ressalva | auditoria N: "coberto" só com a ficha do mapa aberta por cima e sob avisos passageiros ("Desfazer", "Planilha baixada", "Dia fechado") |
| 71 | Movimento reduzido | feito | U motion-primitives "keeps reduced-motion feedback to a short fade"; N roda com reducedMotion |
| 72 | Darwin 3D só na tela dele | feito | N darwin-3d "só é baixado na tela dele" |
| 73 | Um nome por produto e área | feito | U naming "no screen or message uses another name" |
| 74 | ⌘K, Ctrl K ou toque | feito | N busca "o atalho abre e fecha"; U command-search |
| 75 | Achar tela com erro de acento | feito | U command-search "accents are not needed" |
| 76 | Empresa por nome ou telefone | feito | N busca "abre a ficha pelo telefone" |
| 77 | Criar tarefa ou proposta pela busca | feito | N busca "cria uma tarefa"; N proposta "pela busca" |
| 78 | Perguntar ao Darwin | feito (sem IA real) | N busca "sem resultado, a frase vai para o Darwin" |
| 79 | Setas | feito | N busca "busca no modo" |
| 80 | Aparelho lembra contas | feito | N contas; U device-accounts |
| 81 | Alternar em dois toques | feito | N contas "adicionar, trocar ida e volta" |
| 82 | Nome, logo e cor da conta | feito | U device-accounts "shows name, company, colour and logo" |
| 83 | Remover conta | feito | N contas "perder o acesso, remover, sair" |
| 84 | Nunca misturar contas | feito | N contas; N completo "duas empresas que não se enxergam" |
| 85 | Recuperar senha por e-mail | feito (envio simulado) | N senha "esqueci a senha, do pedido à entrada" |
| 86 | Mesmo total de abordagens | feito | U same-numbers; N completo |
| 87 | Meta de propostas no Painel | feito | U goal-rings, dashboard-charts |
| 88 | Importar PDF com propostas | feito | U goal-cycle-imports / metric-import "proposals sent" |
| 89 | Encerrar ciclo após importar | feito | U metric-import-restricted-role "imports proposals, closes both cycles..." |
| 90 | Importação no período certo ao mudar o dia | feito | idem ("changes the start day") |
| 91 | Ponto ou vírgula | feito | U money; N fluxos (venda "1.500" e "90,50") |
| 92 | Conversão pequena não vira zero | feito | U dashboard-charts formatPercent (0,4%) |
| 93 | Anéis com números legíveis | feito | U goal-rings "writes millions in full" |
| 94 | Financeiro e Clientes iguais | feito | U report-numbers "give the same sales, revenue and MRR"; N completo |
| 95 | Previsão por etapa | feito | U forecast; N relatorios |
| 96 | Exportar planilha | feito (CSV; Excel real não conferido) | N exportar; U export-csv |
| 97 | Português claro nos relatórios | feito | U report-notes, report-pdf-wording |
| 98 | Aviso de retorno vencido no celular | feito (push simulado, sem aparelho) | U notification-sending; N avisos |
| 99 | Resumo da manhã e lista do Darwin | feito (idem) | U notification-sending, notification-cron |
| 100 | Ligar e desligar cada aviso | feito (idem) | N avisos "ligar e desligar" |
| 101 | Tela em português na falha | feito | U failure-pages; N aparencia "carregando, erro e endereço inexistente" |

## Decisões de implementação e de teste

| Necessidade | Estado | Prova |
|---|---|---|
| Uma versão, fora da principal | feito | branch; nenhum push |
| Roteiro de publicação | feito | docs/publicacao.md |
| Banco só acrescenta; versão atual funciona depois | feito | ensaio: 37 tabelas com contagem e conteúdo iguais; código de origin/main navegou e gravou sobre o banco atualizado, antes e depois do código novo |
| Ordem das fontes e três tentativas; falha guardada como falha | feito | U prospecting-daily-fill |
| Pedido com cidade fica na cidade | feito | U prospecting-daily-fill "a city named in a chat request is never replaced" |
| Google uma vez, dobro, até 20, com teto | feito | U prospecting-daily-fill "asked once, for at most 20"; U paid-search |
| Duas faixas; nome confirma nicho | feito | U prospecting-daily-fill |
| Reinício após 30 min, até três; sem repetir consulta paga | feito | U prospecting-recovery, resume-daily-campaign |
| Empresas independentes, paralelismo limitado | feito | U organizations-parallel |
| Hoje: fila única por urgência com motivo | feito | U today, today-queue |
| Regras de Respondeu / Sem resposta / Ligar depois; reagenda em vez de duplicar | feito | U contact-outcome |
| Desfazer curto, do autor, sem mudança posterior | feito | U contact-outcome, lead-stage-undo |
| Primeira abordagem vale como interação e habilita cadência | feito | U cadence |
| Conflito no arraste volta e explica | feito | N funil "conflito com outra pessoa" |
| Motivo de perda com opções fixas | feito | U lead-discard-reason |
| Sistema não envia mensagens sozinho | feito | N mensagens "sem nada ser enviado" |
| Proposta guarda preço e retrato da marca | feito | U proposals "keeps its prices and brand" |
| Link longo, uma versão, 30 dias, desligável | feito | U proposal-link |
| Página pública sem indexação e sem dados do visitante | feito | U proposal-public; `robots: noindex` |
| Link sem aceite | feito | N link |
| Cores por variáveis; contraste 4,5; texto 13 px; alvo 44 px | feito | U fixed-colors, brand-colors, theme; auditoria N |
| Cookies por 30 dias, sem senha; recarga ao trocar | feito | U device-accounts; N contas |
| Uma definição de abordagem; corte em Brasília | feito | U approach-events, same-numbers |
| Serviços externos ocultos sem chave | feito | N mapa (USAGE_MAP_KEY=''), N avisos (USAGE_NO_PUSH=1); U password-reset |
| Testes no navegador e da pesquisa diária completa | feito | tests/usage, workflows |
| Banco vazio e cópia do estado anterior, perfil restrito | feito | robô (banco vazio) e ensaio mig_06 com `atelier_app` |
| Capturas com auditoria | feito | `.scratch/capturas/28/` |
| Testes antigos continuam passando | feito | U: 1441 passam, 5 pulados, 0 falhas |


## Depois da revisão final (ponta cad5fb8, verificada em 30/12/2026)
- 30 consertos de notas/revisao.md feitos; 1.498 testes unitários, 4 da rotina; robô 504 cenários passaram, 12 pulados (4 de proposta falharam por expectativa antiga do teste, corrigida e repetida: 14 passaram).
- 69: inventário em inventario.md (619 itens). O que sumiu sem querer voltou (itens 22 a 30).
- Continuam: 21 sem Desfazer ao concluir; decisões do dono: adiar retorno de colega, vendedor reabrir o dia, telas antigas agent-workspace e research-campaign-panel, 5 complementos pagos por dia na rotina.
