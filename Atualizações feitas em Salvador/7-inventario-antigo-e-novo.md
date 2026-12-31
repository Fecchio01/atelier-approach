# Inventário: sistema antigo (origin/main 8b44a7d) x atual (HEAD 745b4a6)

Conferência só por leitura de código; nada foi executado.

| Área | Itens | SUMIU | Mudou de comportamento |
|---|---|---|---|
| A. Dashboard, navegação e acesso | 103 | 4 | 27 |
| B. Funil, ficha, clientes, lixeira | 156 | 3 | 30 |
| C. Pesquisa, Darwin, agentes | 168 | 8 | 26 |
| D. Metas, importadores, relatórios | 133 | 6 | 32 |
| E. Financeiro, equipe, configurações | 59 | 2 | 21 |
| Total | 619 | 23 | 136 |

As 619 linhas incluem 6 itens novos (B). Há repetições entre áreas (selo "Prospect": B e C; Darwin 3D: A e C; ids no PDF: C e D; "Reabrir dia": A, C e D). SUMIU sem repetição: 20.

## Dashboard, navegação e acesso

Abreviações: `P` antigo = `app/(app)/page.tsx`; `PN` = `app/(app)/painel/page.tsx`. Arquivos sem pasta = `components/`. Veredito: igual / mudou de lugar / mudou de comportamento / SUMIU.

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| A1 | URL `/` abre o dashboard | P:65 | app/(app)/page.tsx:14-39; PN:75 | mudou de comportamento | `/` abre "Hoje" (fila); o dashboard fica em `/painel`, pelo menu. Todos os papéis |
| A2 | `?period=day, week, month` (padrão week) | P:65-69 | PN:75-81; app/(app)/page.tsx:18-19 | mudou de lugar | `/?period=x` redireciona para `/painel?period=x` |
| A3 | Seletor Hoje/Semana/Ciclo mensal, sem ir ao servidor | dashboard-period-selector.tsx:8-35 | dashboard-period-selector.tsx:12-30; PN:256 | mudou de comportamento | Oculto quando a empresa não tem leads nem importações (`isNew`, PN:239) |
| A4 | URL atualizada ao trocar período; Cmd/Ctrl/Shift+clique abre o link | dashboard-period.tsx:12-16; selector:18-22 | dashboard-period.tsx:15; selector:17-21 | mudou de lugar | Caminho `/painel` |
| A5 | Nome da empresa no topo | P:237 | PN:251 | mudou de lugar | |
| A6 | Título e subtítulo com período e lotes importados | P:238-239 | PN:252-253 | mudou de lugar | "Visão operacional" virou "Painel"; subtítulo oculto em `isNew` |
| A7 | Botão Pesquisar empresas | P:243 | PN:257-259 | mudou de lugar | |
| A8 | Fechar o dia (POST /api/reports) | daily-close-control.tsx:22,73; P:250 | dashboard-actions.tsx:23,31; lib/dashboard-menu.ts:6; use-daily-close.ts:39; PN:260 | mudou de comportamento | Era cartão visível; agora item do menu "..." do Painel (e cartão em Relatórios). Todos os papéis. Texto "Salva um retrato das atividades..." não está mais no Painel |
| A9 | Estado "Fechando..." e erro do fechamento | daily-close-control.tsx:56,74 | dashboard-actions.tsx:32-38 | mudou de lugar | Acrescenta aviso (toast) de sucesso |
| A10 | "Dia fechado" + Abrir relatório de hoje (`/relatorios?period=day&date=`) | daily-close-control.tsx:60-61; P:250 | dashboard-actions.tsx:33-36; PN:218,260 | mudou de lugar | Também no menu |
| A11 | Reabrir dia, com confirmar / manter fechado (DELETE /api/reports) | daily-close-control.tsx:62-70 | dashboard-actions.tsx:27,39-45; lib/dashboard-menu.ts:8 | mudou de comportamento | Só dono/gestor. Vendedor perdeu (menu e API 403, app/api/reports/route.ts:288) |
| A12 | Aviso de próximos descartes (título e texto) | dashboard-lifecycle-warnings.tsx:5-16; P:254 | dashboard-lifecycle-warnings.tsx:5-16; PN:272 | mudou de lugar | |
| A13 | Item do aviso: nome, etapa, origem, prazo, tempo restante, link `/crm?lead=` | dashboard-lifecycle-warning-list.tsx:14-20 | idem:14-20 | mudou de lugar | |
| A14 | Ver mais / Ver menos dos avisos | idem:35-42 | idem:35-42 | mudou de lugar | |
| A15 | Receita vendida + negócios ganhos | P:261-263 | PN:277 | mudou de lugar | |
| A16 | MRR | P:222 | PN:278 | mudou de lugar | Rótulo "Mensalidade (MRR)" |
| A17 | Abordagens, Interesses, Reuniões (números) | P:223-225 | PN:279-281 | mudou de lugar | |
| A18 | Legendas dos cartões "Contatos iniciados", "Leads qualificados", "Reuniões registradas" | P:223-225 | — (PN:279-281 sem `detail`) | SUMIU | Só texto explicativo |
| A19 | Forma de contar abordagens (números do painel) | P:102,176-182 (atividades da janela) | PN:177,191; lib/approach-loader.ts:10-45; lib/metrics.ts | mudou de comportamento | Lê o histórico inteiro da empresa: contato posterior não conta como abordagem nova. Valores podem diferir |
| A20 | Gráfico Ritmo de prospecção: título e totais | P:276; dashboard-trend-chart.tsx:57-67 | PN:294; dashboard-trend-chart.tsx:57-67 | mudou de lugar | |
| A21 | Gráfico de linhas, legenda, eixos, leitura por cursor, pontos | dashboard-trend-chart.tsx:69-106 | dashboard-trend-chart.tsx:81-121 | mudou de comportamento | Com menos de 3 registros no período o gráfico não aparece (:73-79); só totais e aviso |
| A22 | Dados do gráfico para leitor de tela; mensagem sem movimentação | idem:107-110 | idem:68-70,76 | igual | |
| A23 | Meta semanal/mensal: intervalo de datas e dia de início | P:284,295 | PN:243-244,286 | mudou de lugar | |
| A24 | Editar metas (`/metas`), 2 links | P:286,297 | PN:287 | mudou de lugar | Visível a todos, como antes. Em empresa nova sem meta o cartão some; resta "Definir metas" só dono/gestor (PN:268) |
| A25 | % do período e dias restantes | charts/goal-charts.tsx:47 | charts/goal-charts.tsx:90 | igual | |
| A26 | Colunas por meta comparando % do alvo, linha tracejada "ritmo de hoje" e legenda | charts/goal-charts.tsx:49-50,54-89 | charts/goal-charts.tsx:92-103 (anéis) | SUMIU | A linha/marca de ritmo de hoje não existe mais; resta o status textual por meta |
| A27 | Todas as metas visíveis de uma vez | charts/goal-charts.tsx:35,63-75 | charts/goal-charts.tsx:52-53,105-108; PN:288 | mudou de comportamento | Só 3 principais; as demais em "Ver as outras N metas" |
| A28 | Atual / alvo / % e status por meta | charts/goal-charts.tsx:40,84-86 | charts/goal-charts.tsx:44-66 | mudou de comportamento | Status novos ("Abaixo da meta", "Prazo encerrado"); moeda sem notação compacta |
| A29 | Quanto falta e quanto por dia | charts/goal-charts.tsx:67-69 (tooltip) | charts/goal-charts.tsx:47-49,66 | mudou de lugar | Agora visível; acima da meta mostra o excedente |
| A30 | Indicadores sem meta | charts/goal-charts.tsx:91-96 | charts/goal-charts.tsx:81-86 | mudou de lugar | No Painel ficam dentro do "Ver as outras" |
| A31 | Meta de Propostas enviadas no dashboard | P:90-93 (alvo não era lido) | PN:100 | mudou de comportamento | Correção: o alvo agora aparece |
| A32 | "Inclui N lotes importados" nas metas | P:289,300 | PN:240,289 | mudou de lugar | |
| A33 | Ações pendentes: total, barra por tipo, 5 grupos com contagem | dashboard-pending-actions.tsx:6-68; P:306 | idem:6-69; PN:273 | mudou de lugar | Subiu na página |
| A34 | Item pendente: nome, dias parado, barra, detalhe, link `/crm?lead=` | idem:16-31 | idem:16-31 | mudou de lugar | |
| A35 | "Ver mais N" por grupo | idem:73-78 | idem:73-78 | mudou de lugar | |
| A36 | Follow-ups: concluídos no período | P:315 | PN:299 | mudou de lugar | Título "Retornos" |
| A37 | Contadores Em atraso / Para hoje / Próximos 7 dias / Feitos em 7 dias | charts/follow-up-chart.tsx:19-29 | charts/follow-up-chart.tsx:20-30; PN:300 | mudou de lugar | |
| A38 | Barras por dia (feitos e agendados, tooltip) e legenda | charts/follow-up-chart.tsx:31-52 | charts/follow-up-chart.tsx:32-52 | mudou de comportamento | Só desenha com 3 ou mais registros (:17) |
| A39 | Eixo com dia da semana e número | charts/follow-up-chart.tsx:53-57 | charts/follow-up-chart.tsx:54-58 | mudou de comportamento | Só o número (dia alternado em tela estreita); dia da semana fica no tooltip |
| A40 | "Ver as empresas": Em atraso, Para hoje, Próximos | P:320-332 | PN:301-313 | mudou de lugar | Colunas empilhadas |
| A41 | Item: empresa, responsável, data, link `/crm?lead=` | dashboard-follow-ups.tsx:19-36 | idem:19-36; PN:310 | mudou de lugar | |
| A42 | "Ver mais N empresas" | idem:45-52 | idem:45-52 | mudou de lugar | |
| A43 | Funil atual: total, barras por etapa (quantidade, %), "fora do caminho" | P:342-344; charts/funnel-chart.tsx:20-30 | PN:317-318; charts/funnel-chart.tsx:21-33 | mudou de lugar | Com zero empresas mostra só mensagem (:26) |
| A44 | "Abrir o funil no CRM" | charts/funnel-chart.tsx:31 | charts/funnel-chart.tsx:34 | mudou de lugar | |
| A45 | Desempenho da equipe: Membro, Abordagens, Interesses, Reuniões, Vendas, Vendido; vazio | P:352-358 | PN:322-340 | mudou de lugar | Cartões em tela estreita; sem as iniciais do membro (enfeite) |
| A46 | Meu desempenho: nome + 5 números | P:370-377 | PN:343-351 | mudou de lugar | |
| A47 | Rodapé com nome da empresa | P:382-383 | PN:356-357 | mudou de lugar | |
| A48 | Atualização automática (GET /api/crm/board-version, 12 s e ao voltar à aba) | dashboard-shared-sync.tsx:17-32; P:234 | idem:17-32; PN:248; app/(app)/page.tsx:29 | mudou de comportamento | Versão passa a mudar em qualquer edição de empresa (lib/crm-board-version.ts). Rota igual |
| A49 | Processamento do ciclo de vida ao abrir | P:75 | PN:86; app/(app)/page.tsx:22 | igual | |
| A50 | Animação de entrada dos cartões | dashboard-motion-card.tsx:9-20 | — | SUMIU | Só visual, sem função |
| A51 | Logo no menu lateral/topo/gaveta leva a `/` | app-shell.tsx:55; mobile-navigation.tsx:84,143 | app-shell.tsx:91; mobile-navigation.tsx:57,123 | mudou de comportamento | Leva a "Hoje"; mostra logo da empresa se houver |
| A52 | Menu desktop: Painel | mobile-navigation.tsx:22; app-shell.tsx:59-66 | destinations.ts:31; app-shell.tsx:102-112 | mudou de lugar | `/painel`; novo item "Hoje" |
| A53 | Menu desktop: Financeiro, Funil, Darwin, Empresas, Metas, Relatórios, Equipe | mobile-navigation.tsx:23-29 | destinations.ts:32-38 | mudou de lugar | "Empresas" virou "Pesquisa". Todos os papéis, como antes |
| A54 | Barra mobile: Painel | mobile-navigation.tsx:33 | destinations.ts:31; mobile-navigation.tsx:131-141 | mudou de lugar | Agora dentro de "Mais" |
| A55 | Barra mobile: Darwin | mobile-navigation.tsx:36 | mobile-navigation.tsx:61,131-141 | mudou de lugar | Em "Mais"; ícone no topo abre a conversa |
| A56 | Barra mobile: Pesquisar e CRM | mobile-navigation.tsx:34-35,95-111 | destinations.ts:32-33; mobile-navigation.tsx:71-91 | mudou de lugar | "Pesquisa" e "Funil" |
| A57 | "Mais": abrir gaveta | mobile-navigation.tsx:112-124 | mobile-navigation.tsx:93-104 | igual | |
| A58 | Fechar gaveta: X, Esc, toque fora, ao navegar | mobile-navigation.tsx:132-146,161 | mobile-navigation.tsx:112-127,143 | igual | |
| A59 | Gaveta: Financeiro, Metas, Relatórios, Equipe | mobile-navigation.tsx:152-168 | mobile-navigation.tsx:131-152 | igual | Também Painel e Darwin |
| A60 | Gaveta: Meu perfil (nome, e-mail) | mobile-navigation.tsx:172-175 | mobile-navigation.tsx:155-158 | mudou de lugar | "Configurações", `/configuracoes` |
| A61 | Sidebar: Meu perfil (foto, nome) | app-shell.tsx:69-72 | app-shell.tsx:115-123 | mudou de comportamento | "Configurações" é link; foto/nome abrem folha "Contas" |
| A62 | Avatar no topo mobile leva a `/configuracoes` | mobile-navigation.tsx:87-89 | mobile-navigation.tsx:62-64; account-switcher.tsx:36-45,58 | mudou de comportamento | Abre "Contas"; Configurações vira 2 toques |
| A63 | Sair da conta (sidebar e gaveta) | app-shell.tsx:73; mobile-navigation.tsx:176-181; app/(app)/layout.tsx:7-10 | app-shell.tsx:124; mobile-navigation.tsx:163-168; app/(app)/layout.tsx:14-21 | mudou de comportamento | Também remove a conta lembrada e os avisos deste aparelho. Vai a `/login` |
| A64 | Indicador "Abrindo X…", bloqueio de clique duplo, limpar em erro | app-shell.tsx:20-52 | app-shell.tsx:41-54,68-88 | igual | |
| A65 | Evento para abrir configurações ao tocar no link | app-shell.tsx:21 | app-shell.tsx:42 | igual | |
| A66 | Guardar posição da Pesquisa | app-shell.tsx:27 (ao ir para /pesquisa) | app-shell.tsx:46 (ao sair de /pesquisa) | mudou de comportamento | Retorna onde a pessoa estava |
| A67 | Pré-carregamento no hover/foco/toque; clique modificado | app-navigation-link.tsx:13-33 | idem:13-33 | igual | |
| A68 | Mascote Darwin 3D flutuante em todas as telas | agent-chat.tsx:151-172; darwin-companion.tsx:12-72 | darwin-button.tsx:9-22 | SUMIU | Resta ícone 2D (sidebar app-shell.tsx:100; topo mobile :61). 3D só no painel de prospecção (autonomous-prospecting-panel.tsx:319) |
| A69 | Status visível do Darwin (Pesquisando, na fila, Pensando, atenção, concluída, Pronto) | agent-chat.tsx:49-53,160-163 | darwin-button.tsx:11-12,21; darwin-presence.tsx | mudou de comportamento | Só ponto colorido, tooltip e rótulo de leitor de tela |
| A70 | Abrir conversa com Darwin | agent-chat.tsx:151-159 | darwin-button.tsx:14-17; agent-chat.tsx:81-92 | mudou de lugar | |
| A71 | Abrir com empresa em contexto (evento `darwin:open-chat`) | agent-chat.tsx:74-86 | agent-chat.tsx:71-92 | igual | |
| A72 | Fechar: X, Esc, clique no fundo | agent-chat.tsx:178-180,194 | agent-chat.tsx:166-168,179 | igual | |
| A73 | Limpar conversa / Remover contexto | agent-chat.tsx:193,204 | agent-chat.tsx:159,178,186 | igual | |
| A74 | Perguntas rápidas (gerais e da empresa) | agent-chat.tsx:26-31,208 | agent-chat.tsx:25-30,190 | igual | "CRM" virou "funil" |
| A75 | Campo (500) e enviar; POST /api/agents/chat | agent-chat.tsx:100-137,223-239 | agent-chat.tsx:106-146,205-211 | igual | API só muda texto de erro |
| A76 | Rascunho editável e copiar | agent-chat.tsx:212-216 | agent-chat.tsx:194-198 | igual | |
| A77 | Fontes da resposta; carregando; erro | agent-chat.tsx:219-220,247-261 | agent-chat.tsx:201-202,217-231 | igual | |
| A78 | Presença do Darwin (setMode) | darwin-presence.tsx:16-22 | darwin-presence.tsx:16-22 | igual | |
| A79 | Atalhos de teclado (só Esc nos diálogos) | mobile-navigation.tsx:132; agent-chat.tsx:178 | mobile-navigation.tsx:112; agent-chat.tsx:166; search-palette.tsx:84-92,224-232 | igual | Novo Cmd/Ctrl+K com setas e Enter |
| A80 | Tela de carregamento | app/(app)/loading.tsx:5-37 | app/(app)/loading.tsx:3-16 | igual | Esqueleto redesenhado |
| A81 | Tela de erro: Tentar novamente | app/(app)/error.tsx:6-15 | app/(app)/error.tsx:8-21 | igual | Acrescenta "Ir para o início" |
| A82 | Guardas do app: sem sessão vai a `/login`; não configurada vai a `/configurar-empresa` | app/(app)/layout.tsx:14-16 | app/(app)/layout.tsx:25-27 | igual | |
| A83 | Foto de perfil no menu; GET /api/profile/avatar/[version] | app/(app)/layout.tsx:18-22 | app/(app)/layout.tsx:29-38 | igual | Rota inalterada |
| A84 | PWA: manifesto, ícones, telas de abertura, tema escuro fixo | app/layout.tsx:4-40 | app/layout.tsx:11-55; public/manifest-v7.webmanifest | mudou de comportamento | Nome "Arvello", ícones novos, tema escolhido pelo usuário |
| A85 | Login: e-mail, senha (obrigatórios), Entrar, "Entrando..." | app/login/page.tsx:77-80 | app/login/page.tsx:58-65 | igual | Novo "Lembrar esta conta" (marcado) |
| A86 | Login: sucesso vai a `/` | app/login/page.tsx:22-24 | app/login/page.tsx:43,50 | mudou de comportamento | `/` agora é "Hoje" |
| A87 | `?error=credentials` | app/login/page.tsx:27,74 | app/login/page.tsx:23,46,55 | mudou de comportamento | Novo bloqueio por tentativas (lib/login.ts:5-17), além de `expired` e `full` |
| A88 | `?password=updated` | app/login/page.tsx:75 | app/login/page.tsx:56 | igual | |
| A89 | Link Criar minha empresa; textos e 3 passos | app/login/page.tsx:34-66,82-83 | app/login/page.tsx:68,76-115 | igual | |
| A90 | Sessão: duração e invalidação | lib/auth-config.ts:8-21; lib/auth.ts:29-45 | lib/auth-config.ts:11-30; lib/auth.ts:68-71 | mudou de comportamento | Troca de senha derruba outras sessões; sem "lembrar" expira em 12 h; SessionGuard expulsa quem perdeu acesso |
| A91 | Cadastro `/cadastro`: nome, e-mail, senha, Criar conta, Entrar, `?error=invalid, email, invite` | app/cadastro/page.tsx:4-9; signup-form.tsx:23-32 | app/cadastro/page.tsx:5-10; signup-form.tsx:32-43 | igual | Novos erros `full`, `limit` |
| A92 | Cadastro: criação e entrada | signup-form.tsx:16-20; lib/signup.ts | signup-form.tsx:20-30; lib/signup.ts | mudou de comportamento | Limite de 20 por hora por origem; transação única; destino `/` = "Hoje" |
| A93 | Convite `/convite/[token]`: válido, inválido (Ir para o login), Entrar na equipe como vendedor | app/convite/[token]/page.tsx:7-17 | app/convite/[token]/page.tsx:9-19 | igual | "Cancelar e voltar" se já logado |
| A94 | Guardas de `/configurar-empresa` | app/configurar-empresa/page.tsx:8-12 | idem:8-12 | igual | |
| A95 | 5 passos com todos os campos, etiquetas, progresso, Voltar, Continuar, Criar empresa, validações | company-onboarding.tsx:15-21,32-57,66-119 | company-onboarding.tsx:16-22,34-61,70-128 | igual | Novo bloco opcional de cores e logo no passo 1 |
| A96 | Valores de capital e lucro | company-onboarding.tsx:50-51; lib/company-fields.ts | company-onboarding.tsx:42,53-54; lib/company-fields.ts | mudou de comportamento | Aceita "1500.50"; texto ilegível dá erro em vez de ser descartado |
| A97 | Botão final "Abrir o painel" (`/`) | company-onboarding.tsx:76 | company-onboarding.tsx:82 | mudou de comportamento | "Ver o que fazer hoje"; abre "Hoje" com recarga completa |
| A98 | Action finishOnboarding (vendedor recusado) | app/configurar-empresa/actions.ts:6-18 | idem:7-24 | igual | Aceita marca opcional. commercial-settings não é usado no onboarding |
| A99 | Logout (server action) | app/(app)/layout.tsx:7-10 | app/(app)/layout.tsx:14-21; app/api/accounts/route.ts:206-215 | mudou de comportamento | Ver A63; há "Sair de todas" |
| A100 | GET/POST /api/auth/[...nextauth] | app/api/auth/[...nextauth]/route.ts:3 | idem:3 | igual | |
| A101 | Middleware: rotas públicas (login, cadastro, convite, csrf, callback, 5 crons, webhook, brand, glb, manifestos, ícones) | middleware.ts:10-26 | middleware.ts:41-60,74-78 | igual | Novas: `/p/*`, recuperação de senha, `/api/accounts`, `/sw.js`, abertura de aviso |
| A102 | Middleware: sem sessão redireciona a `/login` | middleware.ts:28-32 | middleware.ts:80-84 | igual | |
| A103 | Middleware: pedidos de página de outra conta e renovação de cookie | — | middleware.ts:64-72,92-107 | mudou de comportamento | 409 "Você trocou de conta"; cookie só renova ao abrir página |

## Funil, ficha, clientes e lixeira

Antigo = origin/main; Atual = HEAD (.worktrees/06). Prefixos: `kb` components/kanban-board.tsx, `fc` components/funnel-card.tsx, `ld` components/lead-detail-modal.tsx, `q` components/crm-action-queue.tsx, `sv` components/crm-saved-views.tsx, `tf` components/crm-task-form.tsx, `ac` components/active-clients.tsx, `add` components/add-client-dialog.tsx, `pp` components/lead-proposals-panel.tsx, `cp` components/lead-cadence-panel.tsx, `lc` components/lead-card.tsx, `pg` app/(app)/crm/page.tsx. Papel: salvo indicação, qualquer usuário logado nos dois lados.

### Funil (/crm)

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| B1 | Parâmetro `?lead=` abre a ficha | pg:14-15, kb:56,75 | pg:16, kb:102,128 | igual | |
| B2 | Parâmetro `?notice=duplicate` (aviso) | pg:39 | pg:48 | igual | texto "funil" |
| B3 | Parâmetro `?proposta=` | - | pg:16, kb:129-130 | novo | abre a ficha já na proposta |
| B4 | Ciclo de vida processado ao abrir | pg:17 | pg:17 | igual | |
| B5 | Cabeçalho da página (selo, título, instrução) | pg:38 | pg:47 | mudou de lugar | selo passa a ser o nome da empresa |
| B6 | Abas Funil / Ações / Clientes ativos | kb:210-212 | kb:438-443 | igual | setas do teclado são novas (kb:378-385) |
| B7 | Contador de clientes (ativos/informados) | kb:212 | kb:441 | igual | |
| B8 | Aviso "agora está em Clientes ativos" | kb:214 | kb:446,516 | igual | |
| B9 | Atualização automática (12 s, visibilidade) | kb:76-99 | kb:143-166 | igual | versão do quadro agora soma `lead.version` (lib/crm-board-version.ts) |
| B10 | Recarregar ao voltar (pagehide/pageshow) | kb:111-137 | kb:177-206 | igual | |
| B11 | Busca de empresas | kb:223-229 | kb:453-460 | igual | |
| B12 | "N empresas encontradas" e "Limpar busca" | kb:253-256 | kb:466 | igual | |
| B13 | Filtro Todas / Com próxima ação / Sem próxima ação / Com telefone ou WhatsApp / Propostas sem retorno | kb:235-241 | kb:72-78,387-390,462 | mudou de comportamento | virou menu do ícone de funil. "Próxima ação" agora inclui tarefas pendentes além de retorno/reunião (lib/crm-card.ts via lib/crm-board.ts:60-66); o resultado dos filtros muda |
| B14 | Ordenar: Ordem atual / Próxima ação / Há mais tempo / Maior venda / Nome | kb:245-251 | kb:79-85,389 | mudou de comportamento | mesmo menu. "Próxima ação" considera tarefas; "Maior valor" usa o valor do cartão, inclusive o da última proposta (lib/crm-board-view.ts:40-45) |
| B15 | Aviso mobile "Deslize para ver todas as etapas" | kb:260 | kb:470-474 | mudou de comportamento | trocado por botões "Ir para etapa" com contagem (tela estreita) |
| B16 | Barra de rolagem horizontal no TOPO do funil (focável, arrastável, sincronizada) | kb:262-264 | - | SUMIU | lib/horizontal-scroll-sync.ts foi apagado. Restam a rolagem nativa embaixo das colunas (kb:475), os botões de etapa e, a partir de 60rem, grade de 6 colunas sem rolagem |
| B17 | Área do funil com rolagem vertical própria (máx. 68dvh) e roda do mouse redirecionada | kb:266-273 | kb:475-476 | SUMIU | a página inteira rola; cabeçalhos das colunas fixos em tela larga (kb:426) |
| B18 | Colunas das etapas (sem Ganho) com contagem | kb:274,176-183 | kb:63,477-480,425-430 | igual | pontos coloridos de etapa saíram |
| B19 | Coluna vazia | kb:202 | kb:400-403 | igual | novo "Nada neste filtro" |
| B20 | Clique no cartão abre a ficha | kb:191 | fc:60; kb:336-340 | igual | também item "Abrir ficha" (fc:50) |
| B21 | Cartão: nome | kb:192 | fc:61 | igual | sem corte de 2 linhas |
| B22 | Cartão: "Salvando etapa…" | kb:193 | fc:63 | igual | |
| B23 | Cartão: "Veio de X" (follow-up) | kb:194 | fc:65 | igual | |
| B24 | Cartão: "Há atividade" / "Sem contato" e ponto verde (tem canal) | kb:196 | fc:75 | mudou de comportamento | só aparece "Sem contato"; o texto "Há atividade" e o ponto saíram |
| B25 | Cartão: canais (nome do único ou "N canais") | kb:197 | fc:76-78 | mudou de comportamento | ícones com aria-label; a informação continua |
| B26 | Novo no cartão: próxima ação, atraso, valor, responsável, dias na etapa, motivo do descarte, menu, arrastar | - | fc:59-84; kb:262-318,500-503 | novo | mover por arraste/menu não existia |
| B27 | Seção "Sem resposta" (título "Outras situações") | kb:278-281 | kb:484-487 | igual | título "Outras situações" saiu |
| B28 | Lixeira: lista e explicação | kb:282,288 | kb:488-495 | igual | |
| B29 | Contagem "N empresas na lixeira" | kb:284 | kb:489 (número no cabeçalho) | mudou de lugar | o número do cabeçalho segue busca/filtro; o antigo era o total |
| B30 | Botão "Esvaziar lixeira" | kb:285 | kb:492; pg:49 `canDelete` | mudou de comportamento | antes todos os papéis; agora só dono/gestor. Vendedor não vê |
| B31 | Confirmar/cancelar exclusão permanente | kb:322-337 | kb:527-545 | igual | virou `<dialog>`; Esc cancela |
| B32 | Aviso "N removidas permanentemente" e erro | kb:160-170,287 | kb:351-369,494 | igual | |

### Ficha: cabeçalho, contatos e resumo

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| B33 | Abrir modal, Esc, clique fora, botão fechar | ld:435,441 | ld:483,491 | igual | |
| B34 | Nome e etapa atual no cabeçalho | ld:440 | ld:487,497-502 | mudou de lugar | etapa é o próprio seletor |
| B35 | "Veio de X" no cabeçalho | ld:440 | ld:504 | igual | novo "Motivo:" (ld:505) |
| B36 | Carregando / erro / "Tentar novamente" | ld:445-446 | ld:546-547 | igual | |
| B37 | Erro de ação | ld:443 | ld:495 | igual | |
| B38 | Abas Contato, Histórico, Venda, Proposta, Cadência | ld:306 | ld:32,541-545 | igual | "Contato" virou "Resumo" |
| B39 | Nicho e endereço | ld:309 | ld:357-358,387-395 | igual | |
| B40 | Telefone publicado e situação do WhatsApp | ld:325-326 | ld:359-360 | igual | |
| B41 | Link WhatsApp publicado | ld:310,481-482 | ld:516-520,574-575 | igual | agora dispara "Como foi?" ao voltar |
| B42 | Link Ligar (tel:) | ld:483-484 | ld:576-577 | igual | idem |
| B43 | Link Instagram | ld:485-488 | ld:578-581 | igual | |
| B44 | Link Site | ld:489-494 | ld:582-587 | igual | |
| B45 | Link Google Maps | ld:495-496 | ld:588-589 | igual | rótulo "Maps" |
| B46 | Novo: Mensagens prontas, Fazer proposta, Próxima ação | - | ld:521,506,522-528 | novo | |
| B47 | "Criar ação" / fechar formulário na ficha | ld:314 | ld:529 | igual | |
| B48 | Formulário de ação dentro da ficha, atualiza histórico | ld:316-323 | ld:531-539,221-225 | igual | título/"Fechar" internos ocultos; "Cancelar" e o botão "Fechar" externo fazem o mesmo |
| B49 | Seletor "Mover para etapa" + "Salvar alterações" | ld:332-340 | ld:498-502,236-254 | mudou de comportamento | escolher já move (sem botão salvar), com "desfazer"; só Reunião e reabrir ganho pedem confirmação (ld:508-515) |
| B50 | Janela fecha depois de mudar etapa | kb:292 (onUpdated) | kb:514-520, ld:236-246 | mudou de comportamento | a ficha fica aberta, exceto venda, ou abertura por arraste para Ganho/Reunião |
| B51 | Data/hora da reunião ao mover e ao editar | ld:338,340 | ld:349-351,363-369,508-515 | mudou de comportamento | lida como horário de Brasília (antes o do aparelho); edição tem botão próprio "Salvar data da reunião" |
| B52 | Reabrir negócio ganho escolhendo etapa | ld:332-335 | ld:499,509,513 | igual | agora pede "Reabrir negócio" |
| B53 | Texto "retorno agendado em N dias" | ld:343 | ld:384 | igual | |
| B54 | Retorno atual (data) | ld:344 | ld:374 | igual | horário de Brasília |
| B55 | Agendar follow-up | ld:348,210-214 | ld:383,272-274 | igual | "Agendar retorno"; a ficha agora permanece aberta |
| B56 | Nova data + Reagendar | ld:346,348 | ld:375-378,275-280 | igual | horário de Brasília |
| B57 | Concluir follow-up | ld:350 | ld:380 | igual | ficha permanece aberta se a etapa mudar |
| B58 | Cancelar follow-up | ld:351 | ld:381 | igual | |
| B59 | Devolver para pesquisa (apaga registro) | ld:357 | ld:488-490 | mudou de comportamento | movido para o menu "Mais opções" e só dono/gestor; vendedor perde a função |
| B60 | Confirmação da devolução | ld:450-461 | ld:556-567,316-329 | igual | |
| B61 | Descartar empresa | ld:358 | ld:396,501 | mudou de lugar | também no seletor de etapa |
| B62 | Confirmação do descarte | ld:462-473 | components/discard-reason-sheet.tsx:25-37; kb:294-297,320-327,523 | mudou de comportamento | agora exige escolher o motivo (um toque conclui) |

### Ficha: venda e histórico

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| B63 | Ganho: resumo venda/MRR | ld:364 | ld:410 | igual | |
| B64 | Ganho: editar venda e MRR e salvar | ld:365-374 | ld:411-420,297-314 | mudou de comportamento | campo de texto em formato brasileiro ("1.500,50"); antes campo numérico |
| B65 | Modo serviço / manual | ld:377-378 | ld:424-426 | igual | |
| B66 | Marcar serviços vendidos | ld:387 | ld:434-439 | igual | |
| B67 | Preço nesta venda | ld:396 | ld:443 | igual | texto em vez de numérico |
| B68 | Total e MRR calculados, avisos | ld:401-402,415 | ld:448-454 | igual | |
| B69 | Venda manual: valor e MRR | ld:407,410 | ld:459,462,465 | igual | idem formato |
| B70 | Fechar negócio | ld:416 | ld:467,283-295 | igual | |
| B71 | Histórico: tipo, canal, data, autor, nota | ld:422-430 | ld:471-480 | igual | sem rolagem interna; datas em Brasília; novo motivo do descarte |

### Ficha: propostas

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| B72 | Selecionar serviços do catálogo | pp:60-66 | pp:187-210 | igual | novo: quantidade e preço |
| B73 | Validade | pp:67 | pp:216 | igual | |
| B74 | Condições e observações | pp:68 | pp:218 | igual | |
| B75 | "Criar rascunho" | pp:29-42,69 | pp:142-161,181,227 | mudou de comportamento | dois passos: "Ver prévia" e "Salvar proposta" |
| B76 | Lista de versões com status | pp:72-73 | pp:240-246 | igual | rótulos novos ("Pronta para enviar") |
| B77 | Itens da versão com preço | pp:74 | pp:247-251 | igual | mostra quantidade x preço |
| B78 | Totais "Venda: X · MRR: Y" | pp:75 | pp:252-255 | mudou de comportamento | mostra "Único: venda − MRR" e "Por mês"; o total "Venda" não aparece mais |
| B79 | Observações da versão | pp:76 | pp:257 | igual | |
| B80 | Baixar PDF | pp:77 | pp:259 | igual | nome do arquivo passou a ter o cliente |
| B81 | "Aprovar versão" (rascunho) | pp:44-53,78 | pp:166-171,261 | igual | "Marcar como pronta"; oculto em ganho/descartado (o servidor já recusava) |
| B82 | Estado vazio e avisos | pp:57,81 | pp:233-239 | igual | |
| B83 | Novo: editar, nova proposta, link ao cliente/WhatsApp | - | pp:260,236,263; components/proposal-link-controls.tsx | novo | |

### Ficha: cadência

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| B84 | Explicação, status, tentativas, próxima tarefa, motivo de pausa | cp:34-35 | cp:35-36 | igual | data em Brasília |
| B85 | Ativar | cp:38 | cp:39 | mudou de comportamento | o servidor aceita também o primeiro contato ou a entrada em Abordado como base (cadence/route.ts) |
| B86 | Retomar | cp:39 | cp:40 | igual | |
| B87 | Pausar | cp:40 | cp:41 | igual | |
| B88 | Encerrar | cp:41 | cp:42 | igual | |

### Ações: lista e calendário

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| B89 | Nova ação | q:279 | q:298 | igual | |
| B90 | Todas / Atribuídas a mim | q:289-290 | q:308-309 | mudou de comportamento | "Atribuídas a mim" inclui as reuniões da equipe |
| B91 | Todas as datas / Atrasadas / Hoje / Futuras | q:293 | q:312 | igual | |
| B92 | Erro e "Tentar novamente" | q:297-298 | q:316-317 | igual | |
| B93 | Lista / Calendário | q:301-302 | q:320-321 | igual | |
| B94 | Selecionar todas (até 100) e contagem | q:318-324 | q:337-343 | igual | |
| B95 | Concluir selecionadas | q:327 | q:346 | mudou de comportamento | em lote agora também avança a cadência (tasks/bulk/route.ts) |
| B96 | Cancelar selecionadas + confirmar/voltar | q:328,338-343 | q:347,357-362 | mudou de comportamento | pausa a cadência ligada à tarefa |
| B97 | Novo responsável + Reatribuir | q:329-336 | q:348-355 | mudou de comportamento | só membros ativos |
| B98 | Avisos do lote e seleção desatualizada | q:345-347 | q:364-366 | igual | |
| B99 | Calendário: navegar dias/semanas e Hoje | q:361-370 | q:380-389 | igual | |
| B100 | Selecionar dia | q:382 | q:401 | igual | |
| B101 | "+" criar ação no dia (09:00) | q:386,400 | q:405,419 | igual | |
| B102 | Evento: hora, tipo, empresa (abre ficha), título, responsável | q:56-65 | q:60-69 | igual | novo tipo "Reunião" |
| B103 | Evento: editar / concluir / cancelar | q:67-69 | q:71-73 | igual | |
| B104 | Legenda | q:405 | q:424 | igual | inclui Reuniões |
| B105 | Item da lista: caixa, empresa, título, tipo, responsável, data, prioridade | q:408-427 | q:427-447 | igual | |
| B106 | Editar / Concluir / Cancelar | q:430-432 | q:449-451 | igual | |
| B107 | "Abrir empresa" (follow-up) | q:433 | q:452 | igual | |
| B108 | Atualização a cada 12 s | q:116-127 | q:128-146 | igual | |

### Visões salvas (só em Ações, nos dois lados)

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| B109 | Presets "Minhas ações" e "Atrasadas" | q:304-306; sv:181 | q:323-325; sv:181 | igual | |
| B110 | Aplicar visão salva | q:307-314; sv:193 | q:326-333; sv:193 | igual | |
| B111 | Salvar visão atual (limite 20) | sv:175,202-208 | sv:175,202-208 | igual | |
| B112 | Renomear (salvar/cancelar) | sv:183-187,194 | sv:183-187,194 | igual | |
| B113 | Excluir (Sim/Não) | sv:189-191,195 | sv:189-191,195 | igual | |

### Formulário de ação

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| B114 | Empresa, descrição, tipo, prioridade, vencimento | tf:84-113 | tf:88-118 | igual | |
| B115 | Responsável | tf:107 | tf:45-47,110-115 | mudou de comportamento | ao editar ação de quem saiu, o campo vem vazio e é obrigatório escolher outro |
| B116 | Salvar/criar, Cancelar, Fechar | tf:82,117-118 | tf:86,121-122 | igual | |

### Clientes ativos

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| B117 | Totais: clientes, MRR, total vendido | ac:23-33 | ac:23-35 | igual | |
| B118 | "Faltam N" | ac:37 | ac:37 | igual | |
| B119 | Adicionar cliente (botão e cartões "Cliente N") | ac:38,56-59 | ac:38,53-57 | igual | |
| B120 | Buscar clientes | ac:43 | ac:41; kb:108,448 | igual | texto persiste ao trocar de aba |
| B121 | Cartão: nome, venda, MRR, desde; abre ficha; ordem por data | ac:22,47-54 | ac:22,44-51 | igual | |
| B122 | Diálogo: abas digitar/procurar, fechar | add:84,89,92 | add:86,91,93 | igual | |
| B123 | Procurar na pesquisa (nome, estado, cidade) e escolher | add:27-60,94-104 | add:27-65,96-108 | igual | usa /api/search |
| B124 | Campos nome, WhatsApp, chips do site, telefone, Instagram, site, endereço, venda, MRR, desde | add:108-120 | add:110-122 | igual | |
| B125 | Salvar cliente | add:64-80,121 | add:67-84,123 | mudou de comportamento | valor ilegível agora gera erro (add:70) em vez de ser descartado |
| B126 | Lista exportável em planilha | - | kb:232-236,444 | novo | |

### Cartão da pesquisa (lead-card)

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| B127 | Foto/identidade com fallback | lc:100-111 | lc:120-130 | igual | miniatura |
| B128 | Selo "Prospect" | lc:115 | - | SUMIU | só rótulo decorativo |
| B129 | Fonte | lc:116 | lc:156 | mudou de lugar | dentro de "Ver dados e prioridade" |
| B130 | Nome/unidade e selo de canal | lc:118-122 | lc:132,136 | igual | |
| B131 | WhatsApp, Ligar, Instagram, Site, Maps | lc:126-131 | lc:139-144 | igual | WhatsApp/ligar disparam "Como foi?" |
| B132 | Dados (endereço, telefone, site, Instagram, WhatsApp, fonte do WhatsApp, coordenadas) | lc:136-143 | lc:147-155 | igual | |
| B133 | "Por que esta prioridade" | lc:145-157 | lc:136 | mudou de lugar | sempre visível, frase "Por que oferecer" |
| B134 | Descartar empresa | lc:163 | lc:162 | igual | |
| B135 | "Abrir no CRM" | lc:169-170 | lc:163-164 | igual | "Abrir no funil" |
| B136 | Marcar como abordada, canal, salvar, cancelar | lc:171-194 | lc:165-184 | igual | |

### APIs

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| B137 | POST /api/leads (business, channel, note, requestId) | app/api/leads/route.ts:27-126 | mesmo:27-127 | igual | só texto "funil" |
| B138 | GET /api/leads/[id] | [id]/route.ts:61-97 | :66-102 | igual | |
| B139 | PATCH /api/leads/[id] (stage, expectedStage, expectedStageEnteredAt, expectedVersion, followUpAt, meetingAt, followUpAction, followUpId, saleValue, mrr, serviceIds, serviceItems, activity) | [id]/route.ts:99-450 | :104-491 | mudou de comportamento | recusa stage `NEW` (:117-122); novos discardReason/discardNote; devolve `undo` |
| B140 | DELETE /api/leads/[id] | [id]/route.ts:452-461 | :493-503 | mudou de comportamento | 403 para vendedor |
| B141 | DELETE /api/leads/trash | leads/trash/route.ts:4-10 | :5-12 | mudou de comportamento | 403 para vendedor |
| B142 | GET /api/leads/[id]/cadence | cadence/route.ts (GET) | idem | igual | |
| B143 | POST cadence (START/PAUSE/RESUME/CANCEL) | cadence/route.ts | cadence/route.ts:32-36 | mudou de comportamento | ver B85 |
| B144 | GET /api/leads/[id]/proposals | proposals/route.ts:8-14 | :20-29 | igual | resposta ganha link, companyName, hasWhatsapp |
| B145 | POST proposals | proposals/route.ts:16-31 | :31-48 | mudou de comportamento | corpo `serviceIds` trocado por `items`; novos deliveryTime, baseVersion, preview; resposta 200 (antes 201) |
| B146 | POST .../approve | approve/route.ts | idem | igual | erro inesperado vira 500 (antes 409) |
| B147 | GET .../pdf | pdf/route.ts | idem | igual | novo nome do arquivo |
| B148 | POST /api/clients | clients/route.ts | idem | igual | |
| B149 | GET /api/crm/tasks | crm/tasks/route.ts:10-70 | :10-85 | mudou de comportamento | inclui itens MEETING; membros removidos fora da lista |
| B150 | POST /api/crm/tasks | tasks/route.ts | tasks/route.ts:99 | mudou de comportamento | responsável precisa estar ativo |
| B151 | PATCH /api/crm/tasks/[id] (UPDATE/COMPLETE/CANCEL) | tasks/[id]/route.ts | idem | mudou de comportamento | responsável ativo; cadência em lib/crm/cadence |
| B152 | POST /api/crm/tasks/bulk | tasks/bulk/route.ts | idem | mudou de comportamento | ver B95-B97 |
| B153 | GET/POST /api/crm/saved-views | saved-views/route.ts | idem | igual | |
| B154 | PATCH/DELETE /api/crm/saved-views/[id] | saved-views/[id]/route.ts | idem (arquivo idêntico) | igual | |
| B155 | GET /api/crm/board-version | board-version/route.ts | idem (arquivo idêntico) | igual | |
| B156 | Rotas novas: undo-move, messages, messages/suggest, proposals/[versionId]/link | - | app/api/leads/[id]/... | novo | não auditadas em detalhe |

### Não determinado
- Sem execução: tudo foi verificado por leitura de código. Aparência, rolagem real em cada largura, sobreposição de janelas e toque não foram testados.

## Pesquisa, Darwin e agentes

Antigo = origin/main; Atual = HEAD (ticket/28). Caminhos relativos à raiz.

### Pesquisa: formulário

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| C1 | Campo Nicho (obrigatório se não houver nome, até 80) | components/search-form.tsx:82-90 | components/search-form.tsx:95-96 | igual |  |
| C2 | Campo Nome da empresa (até 120) | components/search-form.tsx:94-101 | components/search-form.tsx:115-117 | mudou de lugar | Dentro de "Mais filtros" (109, 113); continua no form; o valor ativo aparece resumido (90, 110) |
| C3 | Campo País (Brasil) | components/search-form.tsx:106 | components/search-form.tsx:118-123 | mudou de lugar | Dentro de "Mais filtros" |
| C4 | Região/estado (limpa a cidade) | components/search-form.tsx:112-118 | components/search-form.tsx:97-103 | igual |  |
| C5 | Cidade (desabilitada sem estado) | components/search-form.tsx:123-130 | components/search-form.tsx:104-105 | igual |  |
| C6 | Mostrar empresas já trabalhadas | components/search-form.tsx:143 | components/search-form.tsx:124-127 | mudou de lugar | Dentro de "Mais filtros" |
| C7 | Texto de ajuda sobre busca por nome | components/search-form.tsx:141 | components/search-form.tsx:117 | mudou de lugar |  |
| C8 | Botão Pesquisar / Pesquisando…, Enter envia | components/search-form.tsx:80,133-139 | components/search-form.tsx:93,106 | igual |  |
| C9 | Envio a /api/search com niche,businessName,country,region,city,includeWorked,national | components/search-form.tsx:62 | components/search-form.tsx:54-70 | igual |  |
| C10 | Erro da busca na tela (inclui timeout) | components/search-form.tsx:147 | components/research-screen.tsx:296-308 | mudou de comportamento | Card com título, "Tentar de novo"; no limite diário, link para /agentes; sem rede mostra mensagem em português |

### Pesquisa: resultados, paginação, ordenação

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| C11 | Subtítulo da tela | app/(app)/pesquisa/page.tsx:219 | components/research-screen.tsx:285 | igual | Texto reescrito |
| C12 | Contagem de empresas novas | app/(app)/pesquisa/page.tsx:215,230 | components/research-screen.tsx:278,320 | igual |  |
| C13 | Indicador "Página x de y" no topo | app/(app)/pesquisa/page.tsx:230 | components/research-screen.tsx:320 | mudou de comportamento | Só aparece com mais de 1 página e no modo lista |
| C14 | Ordenação por prioridade (compareProspects, qualidade, canal, nome) e sem repetidos | app/(app)/pesquisa/page.tsx:28-32,199-204 | components/research-screen.tsx:48-52,260-265 | igual |  |
| C15 | Grade de cartões (30 por página) | app/(app)/pesquisa/page.tsx:24,232-236 | components/research-screen.tsx:44,326 | igual | 2 colunas em vez de até 3 |
| C16 | Anterior / Próxima e número da página (retira já abordadas) | app/(app)/pesquisa/page.tsx:100-106,237-243 | components/research-screen.tsx:136-142,327-333 | igual |  |
| C17 | Carregar mais empresas (searchId) | app/(app)/pesquisa/page.tsx:177-213,247-253 | components/research-screen.tsx:238-274,339-343 | igual |  |
| C18 | Aviso de pesquisa expirada (410) e erro de continuação | app/(app)/pesquisa/page.tsx:189-193,246 | components/research-screen.tsx:250-254,338 | igual |  |
| C19 | Estado vazio "nenhum prospect" | app/(app)/pesquisa/page.tsx:226 | components/research-screen.tsx:280,310 | igual | Texto reescrito |
| C20 | Leitura dos sites oficiais da página (/api/search/contacts) | app/(app)/pesquisa/page.tsx:70-97 | components/research-screen.tsx:106-133 | igual | No mapa lê só a empresa aberta |
| C21 | Manter busca, filtros, página e rolagem ao voltar | app/(app)/pesquisa/page.tsx:48-65,108-125 | components/research-screen.tsx:74-98,144-161 | mudou de comportamento | Agora separada por conta; ?nicho= tem prioridade sobre a busca salva |
| C22 | Links de atribuição (Overture, Foursquare, OpenStreetMap) | app/(app)/pesquisa/page.tsx:257 | components/research-screen.tsx:367 | igual |  |
| C23 | Parâmetros de URL aceitos pela tela | app/(app)/pesquisa/page.tsx:34 (nenhum) | app/(app)/pesquisa/page.tsx:10,19 | igual | Novo: ?nicho= (acréscimo, nada removido) |

### Pesquisa: cartão, adicionar ao funil, dispensar

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| C24 | Foto pública / identidade visual com fallback | components/lead-card.tsx:100-110 | components/lead-card.tsx:120-130 | igual | Miniatura em vez de faixa grande |
| C25 | Nome e unidade | components/lead-card.tsx:117 | components/lead-card.tsx:132 | igual |  |
| C26 | Rótulo "Prospect" | components/lead-card.tsx:114 | — | SUMIU | Só o rótulo decorativo; sem efeito funcional |
| C27 | Fonte: {source} | components/lead-card.tsx:115 | components/lead-card.tsx:156 | mudou de lugar | Dentro de "Ver dados e prioridade" |
| C28 | Selo do melhor canal | components/lead-card.tsx:119-121 | components/lead-card.tsx:113,136 | igual |  |
| C29 | Abrir WhatsApp / WhatsApp pelo telefone | components/lead-card.tsx:126-127 | components/lead-card.tsx:139-140 | mudou de comportamento | Mesmo link; agora dispara o aviso de registro de contato (contactProps) |
| C30 | Ligar | components/lead-card.tsx:128 | components/lead-card.tsx:141 | mudou de comportamento | Idem: registro de contato |
| C31 | Instagram, Site, Google Maps | components/lead-card.tsx:129-131 | components/lead-card.tsx:142-144 | igual |  |
| C32 | Detalhes: endereço, telefone, "publicado no site oficial", site, Instagram | components/lead-card.tsx:135-141 | components/lead-card.tsx:133,147-153 | igual | Endereço também no topo do cartão |
| C33 | Detalhes: WhatsApp (número, página fonte, números do site, estados sem link) | components/lead-card.tsx:142 | components/lead-card.tsx:154 | igual |  |
| C34 | Coordenadas | components/lead-card.tsx:143 | components/lead-card.tsx:155 | igual |  |
| C35 | "Por que esta prioridade" (lista de razões / "dados já cadastrados") | components/lead-card.tsx:145-156 | components/lead-card.tsx:136 | mudou de lugar | Agora frase visível "Por que oferecer: …" ou "Dados de contato completos." |
| C36 | Marcar como abordada, escolher canal (6), Salvar, Cancelar (POST /api/leads) | components/lead-card.tsx:49-81,170-195 | components/lead-card.tsx:66-98,165-184 | igual |  |
| C37 | Duplicada (409) / "Já trabalhada" / Abrir no CRM | components/lead-card.tsx:62-64,168-169 | components/lead-card.tsx:79-81,163-164 | igual | Rótulo "funil" |
| C38 | Descartar empresa (um clique) | components/lead-card.tsx:83-94,160-167; app/(app)/pesquisa/page.tsx:134-148 | components/lead-card.tsx:100-111,161-162; components/research-screen.tsx:170-185 | mudou de comportamento | Envia também nome/telefone/endereço; a mesma empresa vinda de outra fonte passa a ser excluída, inclusive da lista do Darwin de toda a equipe (lib/research/candidates.ts:88-108) |

### Darwin: pesquisa autônoma (painel)

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| C39 | Título da tela e explicação "não altera o funil nem envia" | app/(app)/agentes/page.tsx:100; components/autonomous-prospecting-panel.tsx:241-243 | components/autonomous-prospecting-panel.tsx:321-322; app/(app)/agentes/page.tsx:123 | mudou de lugar |  |
| C40 | Darwin 3D com estado (128px) | components/autonomous-prospecting-panel.tsx:239 | components/autonomous-prospecting-panel.tsx:319 | mudou de comportamento | 80px; com "reduzir movimento" ou sem WebGL2 fica desenho parado (components/darwin-companion.tsx:47) |
| C41 | Botão Atualizar | components/autonomous-prospecting-panel.tsx:160-170,246-248 | components/autonomous-prospecting-panel.tsx:234-244,327 | mudou de lugar | Menu "Opções da lista" > Atualizar lista |
| C42 | Atualização automática (foco, volta, 15 s) | components/autonomous-prospecting-panel.tsx:91-122 | components/autonomous-prospecting-panel.tsx:131-164 | igual | Também ao salvar contato |
| C43 | Retomada automática do lote incompleto | components/autonomous-prospecting-panel.tsx:124-141 | components/autonomous-prospecting-panel.tsx:166-193 | mudou de comportamento | Roda mesmo com a pesquisa diária desligada (só a pausa bloqueia) e retoma pesquisa travada há 30 min |
| C44 | Card "Automação" (pausada / em execução / na fila / agendada) | components/autonomous-prospecting-panel.tsx:156-158,252 | components/autonomous-prospecting-panel.tsx:211-215,324,333; components/agent-automation-control.tsx:34,42 | mudou de lugar |  |
| C45 | "Limite de hoje N empresas" | components/autonomous-prospecting-panel.tsx:144,253 | components/autonomous-prospecting-panel.tsx:196,323 | mudou de lugar | "X de N empresas hoje" |
| C46 | "Ativas hoje X / N" | components/autonomous-prospecting-panel.tsx:232-234,254 | components/autonomous-prospecting-panel.tsx:198-199,323 | mudou de comportamento | Antes só contava campanhas concluídas sem erro; agora conta tudo que está listado (número pode ser maior); não é mais limitado a N |
| C47 | "Última execução" (data e hora) | components/autonomous-prospecting-panel.tsx:255 | components/agent-automation-control.tsx:37; app/(app)/agentes/page.tsx:119 | mudou de lugar | Só a hora (lista é sempre do dia) |
| C48 | Erro ao atualizar | components/autonomous-prospecting-panel.tsx:257 | components/autonomous-prospecting-panel.tsx:332 | igual |  |
| C49 | Agrupamento por campanha: nicho e local pesquisado (cidade/região/"cobertura nacional") | components/autonomous-prospecting-panel.tsx:289-295 | components/autonomous-prospecting-panel.tsx:217-218,338,349,361-364 | SUMIU | Para campanha concluída e completa não aparece mais onde foi pesquisado; o nicho só dentro da frase de cada empresa. Local só em campanha em andamento ou curta/falha |
| C50 | Selo de status por campanha (Concluída, Cancelada etc.) | components/autonomous-prospecting-panel.tsx:267-269,296 | components/autonomous-prospecting-panel.tsx:338,344-359 | SUMIU | Campanha CANCELADA não mostra status nenhum (explainShortfall devolve null, lib/research/campaign-recovery.ts:159); concluída completa idem |
| C51 | Barra de progresso "Áreas consultadas x/y" | components/autonomous-prospecting-panel.tsx:298-301 | components/autonomous-prospecting-panel.tsx:335-342 | igual |  |
| C52 | Mensagem de erro/aviso da campanha | components/autonomous-prospecting-panel.tsx:267-272,302 | components/autonomous-prospecting-panel.tsx:340,344-351 | mudou de comportamento | Lote curto mostra explicação própria no lugar do texto gravado; campanha completa ou cancelada com erro não mostra o erro |
| C53 | Aviso "Darwin está procurando até N" / vazio pausado / primeira execução | components/autonomous-prospecting-panel.tsx:305,311 | components/autonomous-prospecting-panel.tsx:212-215,365-369 | igual | Vazio ganhou botão Pesquisar empresas |
| C54 | Ver/Ocultar descartadas (contador) | components/autonomous-prospecting-panel.tsx:229-231,260-262,306-309 | components/autonomous-prospecting-panel.tsx:220,328,364 | mudou de lugar | No menu "Opções da lista" |
| C55 | "Sobre os resultados" (conferir nome e endereço) | components/autonomous-prospecting-panel.tsx:313 | app/(app)/agentes/page.tsx:121-125 | mudou de lugar | "Como o Darwin trabalha" |

### Darwin: cada empresa sugerida

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| C56 | Nome, categoria, endereço | components/autonomous-prospecting-panel.tsx:345,348 | components/autonomous-prospecting-panel.tsx:431-432 | igual | Categoria traduzida |
| C57 | Selo "Conferir identidade" | components/autonomous-prospecting-panel.tsx:346 | components/autonomous-prospecting-panel.tsx:437 | igual |  |
| C58 | Google Maps (link gravado ou busca) | components/autonomous-prospecting-panel.tsx:332-334,350 | components/autonomous-prospecting-panel.tsx:405-407,421 | mudou de lugar | No menu "…" da empresa (window.open) |
| C59 | Abrir WhatsApp / WhatsApp / Ligar | components/autonomous-prospecting-panel.tsx:351-353 | components/autonomous-prospecting-panel.tsx:413-416,440 | mudou de comportamento | Mesmos links; agora abrem registro de contato |
| C60 | Site e Instagram | components/autonomous-prospecting-panel.tsx:354-355 | components/autonomous-prospecting-panel.tsx:416-417,440 | igual |  |
| C61 | Número de WhatsApp escrito (+55…) e origem (publicado x telefone) | components/autonomous-prospecting-panel.tsx:357 | — | SUMIU | O número do WhatsApp publicado não aparece em texto em lugar nenhum; só o botão (Ver análise mostra apenas o telefone, 458) |
| C62 | Aviso "Link de WhatsApp indisponível" | components/autonomous-prospecting-panel.tsx:357 | — | SUMIU | Empresa com WhatsApp inválido não é mais sinalizada |
| C63 | Já no funil / Na lixeira + Abrir no CRM | components/autonomous-prospecting-panel.tsx:359-361 | components/autonomous-prospecting-panel.tsx:441 | igual | Um só link; grupo "Já no funil (N)" (363) |
| C64 | Adicionar ao funil (POST promote) e erro por empresa | components/autonomous-prospecting-panel.tsx:172-199,369-372 | components/autonomous-prospecting-panel.tsx:258-281,311,443,445 | igual | Ganhou aviso de sucesso |
| C65 | Confirmação de identidade divergente (Adicionar mesmo assim / Cancelar) | components/autonomous-prospecting-panel.tsx:363-368 | components/autonomous-prospecting-panel.tsx:371-376 | mudou de lugar | Janela em vez de bloco na linha |
| C66 | Descartar com motivo (5 motivos; PATCH discard) | components/autonomous-prospecting-panel.tsx:201-227,373-380 | components/autonomous-prospecting-panel.tsx:284-303,423-424 | mudou de lugar | Menu "…" > "Descartar: motivo" (um toque, com Desfazer) |
| C67 | Motivo exibido na descartada e botão Restaurar | components/autonomous-prospecting-panel.tsx:362 | components/autonomous-prospecting-panel.tsx:438,442 | igual |  |
| C68 | Análise: recomendação, resumo, aderência %, completude %, calibração, aviso heurístico | components/autonomous-prospecting-panel.tsx:384-392 | components/autonomous-prospecting-panel.tsx:422,450-464 | mudou de lugar | Menu "…" > Ver análise |
| C69 | Barra visual da aderência textual | components/autonomous-prospecting-panel.tsx:386 | components/autonomous-prospecting-panel.tsx:456 | SUMIU | Só o número; efeito apenas visual |
| C70 | "N evidências guardadas · fonte" | components/autonomous-prospecting-panel.tsx:382 | components/autonomous-prospecting-panel.tsx:460 | mudou de lugar | Na análise; fonte agora é a real |

### Darwin: próximas ações

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| C71 | Atualizar fila | components/agent-next-actions.tsx:95-97 | components/agent-next-actions.tsx:93 | igual |  |
| C72 | Resumo de hoje: status da pesquisa, empresas, identidade pendente, retornos vencidos, sugestões | components/agent-next-actions.tsx:100-108 | components/agent-next-actions.tsx:111-113 | mudou de lugar | Rodapé em uma linha |
| C73 | Carregando / vazio / aviso | components/agent-next-actions.tsx:110-111,133 | components/agent-next-actions.tsx:96-97,110 | igual |  |
| C74 | Link da empresa (/crm?lead=), etapa, título, motivo | components/agent-next-actions.tsx:116-120 | components/agent-next-actions.tsx:100-102 | igual |  |
| C75 | Rascunhar abordagem (abre o chat com contexto) | components/agent-next-actions.tsx:85-87,123 | components/agent-next-actions.tsx:85-87,105 | igual |  |
| C76 | Criar tarefa (POST next-actions) | components/agent-next-actions.tsx:65-83,124-127 | components/agent-next-actions.tsx:65-83,104 | igual |  |
| C77 | Ver mais ações / Ver menos | components/agent-next-actions.tsx:132 | components/agent-next-actions.tsx:109 | igual |  |

### Darwin: controle da automação e "Como trabalha"

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| C78 | Estado ativas/pausadas, cadências, tarefas na fila | components/agent-automation-control.tsx:21 | components/agent-automation-control.tsx:42 | igual | Agora lista também pesquisa diária, limite, nichos, última execução e link para Configurações (33-45) |
| C79 | Pausar / Retomar automações (PATCH paused) | components/agent-automation-control.tsx:10-19,22 | components/agent-automation-control.tsx:23-32,43 | mudou de comportamento | Botão só para dono/gestor; o vendedor antes via o botão mas recebia 403, então não perde ação |
| C80 | Como o Darwin trabalha + versão da política e limite de análises | app/(app)/agentes/page.tsx:104-108 | app/(app)/agentes/page.tsx:121-125 | igual |  |

### Configurações: prospecção autônoma

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| C81 | Executar pesquisa diária | components/autonomous-prospecting-settings.tsx:74-77 | components/autonomous-prospecting-settings.tsx:84-89 | igual | Dono/gestor. Vendedor vê só leitura (app/(app)/configuracoes/page.tsx:138-143); antes via o formulário e o salvar dava 403 |
| C82 | Máximo de candidatas 5/10/15/20 | components/autonomous-prospecting-settings.tsx:78-82 | components/autonomous-prospecting-settings.tsx:90-94 | igual |  |
| C83 | Horário diário (hora cheia) | components/autonomous-prospecting-settings.tsx:83-85 | components/autonomous-prospecting-settings.tsx:95 | igual |  |
| C84 | Modo Sorteio automático / Escolher meus nichos | components/autonomous-prospecting-settings.tsx:91-100 | components/autonomous-prospecting-settings.tsx:67-72,101-102 | igual |  |
| C85 | Adicionar nicho (botão e Enter; 2-80, até 10, sem duplicar) | components/autonomous-prospecting-settings.tsx:20-39,104-109 | components/autonomous-prospecting-settings.tsx:21-40,104-109 | igual |  |
| C86 | Remover nicho | components/autonomous-prospecting-settings.tsx:111-113 | components/autonomous-prospecting-settings.tsx:110-112 | igual |  |
| C87 | Sugestões de nicho | components/autonomous-prospecting-settings.tsx:115-118 | components/autonomous-prospecting-settings.tsx:114-117 | igual |  |
| C88 | Notas (rotação de cidades, sem modelos pagos, cobertura) | components/autonomous-prospecting-settings.tsx:119,123-126 | components/autonomous-prospecting-settings.tsx:100,117 | igual |  |
| C89 | Próxima janela e aviso da variação de horário | components/autonomous-prospecting-settings.tsx:127-128 | components/autonomous-prospecting-settings.tsx:80-83 | igual | Menção à Vercel/faixa gratuita reescrita |
| C90 | Salvar automação, avisos de sucesso/erro | components/autonomous-prospecting-settings.tsx:41-64,129-133 | components/autonomous-prospecting-settings.tsx:42-65,123-128 | igual |  |
| C91 | Resumo na aba "Pesquisa ativa/pausada · até N por dia" | components/settings-tabs.tsx:67 | components/settings-tabs.tsx:11 (sem resumo); components/autonomous-prospecting-settings.tsx:84-94 | mudou de lugar | Informação só dentro do painel |
| C92 | Link direto ?aba=automacao | lib/settings-tabs.ts:7 | lib/settings-tabs.ts:7 | igual |  |

### Chat do Darwin (interface)

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| C93 | Botão flutuante que abre o chat, em todas as telas | components/agent-chat.tsx:151-172 | components/darwin-button.tsx:9-22; components/app-shell.tsx:100; components/mobile-navigation.tsx:61; components/search-palette.tsx:276 | mudou de lugar | Ícone na barra lateral, no topo do celular e na busca |
| C94 | Texto de estado visível (Pesquisando…, Pensando…, Preciso da sua atenção…) | components/agent-chat.tsx:49-53,160-163 | components/darwin-button.tsx:11-12,21 | mudou de comportamento | Só ponto colorido + title/aria; no celular o texto não é visível. Ponto não reflete "pensando/erro" do chat |
| C95 | Darwin 3D no botão e no cabeçalho do chat | components/agent-chat.tsx:167,186 | components/agent-chat.tsx:173 | SUMIU | Chat usa desenho estático (3D segue só na tela Darwin); efeito visual |
| C96 | Abrir com contexto de empresa (evento darwin:open-chat) e Remover contexto | components/agent-chat.tsx:74-86,202-205 | components/agent-chat.tsx:72-92,184-187 | igual |  |
| C97 | Perguntas rápidas (4 gerais / 3 da empresa) | components/agent-chat.tsx:26-31,206-209 | components/agent-chat.tsx:25-30,188-191 | igual |  |
| C98 | Enviar pergunta (botão/Enter, 2-500; POST chat com leadId e conversa) | components/agent-chat.tsx:100-137,223-239 | components/agent-chat.tsx:106-146,205-210 | igual |  |
| C99 | Limpar conversa | components/agent-chat.tsx:193 | components/agent-chat.tsx:159,178 | igual |  |
| C100 | Fechar (X, Esc, clique fora) | components/agent-chat.tsx:93-98,178-180,194 | components/agent-chat.tsx:99-104,166-168,179 | igual |  |
| C101 | Rascunho editável e Copiar | components/agent-chat.tsx:139-148,212-216 | components/agent-chat.tsx:148-157,194-198 | igual |  |
| C102 | Fontes: cadastro/pesquisa, relatório, hora, motor | components/agent-chat.tsx:247-261 | components/agent-chat.tsx:217-231 | igual | "Overture" e "CRM" reescritos |

### Comandos do chat do Darwin

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| C103 | Mudar horário da pesquisa (SET_RESEARCH_TIME) | lib/agents/darwin-commands.ts:28,160 | lib/agents/darwin-commands.ts:29,161 | igual |  |
| C104 | Horário de fechar o dia (SET_DAILY_CLOSE) | lib/agents/darwin-commands.ts:28,160 | lib/agents/darwin-commands.ts:29,161 | igual |  |
| C105 | Desativar fechamento em horário (DISABLE_DAILY_CLOSE) | lib/agents/darwin-commands.ts:28,160 | lib/agents/darwin-commands.ts:29,161 | igual |  |
| C106 | Ligar/desligar pesquisa diária (SET_RESEARCH_ENABLED) | lib/agents/darwin-commands.ts:28,160 | lib/agents/darwin-commands.ts:29,161 | mudou de comportamento | Desligar a rotina já não impede as pesquisas pedidas no chat (lib/agents/autonomous-prospecting-cron.ts:54,70-71; antes o cron pulava tudo, ver autonomous-prospecting-cron.ts antigo:48-50) |
| C107 | Pausar/retomar tudo (SET_PAUSED) | lib/agents/darwin-commands.ts:28,160 | lib/agents/darwin-commands.ts:29,161 | igual |  |
| C108 | Empresas por dia 1-20 (SET_DAILY_LIMIT) | lib/agents/darwin-commands.ts:28,160 | lib/agents/darwin-commands.ts:29,161 | igual |  |
| C109 | Nichos de todo dia / voltar ao rodízio (SET_ROUTINE_NICHES) | lib/agents/darwin-commands.ts:28,160 | lib/agents/darwin-commands.ts:29,161 | igual |  |
| C110 | Pesquisa numa data (PLAN_RESEARCH) | lib/agents/darwin-commands.ts:28,160 | lib/agents/darwin-commands.ts:29,161 | mudou de comportamento | Com automação pausada responde primeiro o aviso, sem "Pronto."; cidade citada fica fixa, as demais podem expandir; inicia mesmo se o preparo de áreas falhar e houver outra fonte (lib/agents/darwin-commands.ts:245-251,277-315) |
| C111 | Cidades (SET_CITIES) | lib/agents/darwin-commands.ts:28,160 | lib/agents/darwin-commands.ts:29,161 | igual |  |
| C112 | Exigências de contato (SET_REQUIREMENTS) | lib/agents/darwin-commands.ts:28,160 | lib/agents/darwin-commands.ts:29,161 | igual |  |
| C113 | Prazo de retorno em dias (SET_FOLLOW_UP_DAYS) | lib/agents/darwin-commands.ts:28,160 | lib/agents/darwin-commands.ts:29,161 | igual |  |
| C114 | Cancelar pesquisas pedidas (CANCEL_PLANNED) | lib/agents/darwin-commands.ts:28,160 | lib/agents/darwin-commands.ts:29,161 | igual |  |
| C115 | Desfazer (UNDO) | lib/agents/darwin-commands.ts:28,160 | lib/agents/darwin-commands.ts:29,161 | igual |  |
| C116 | Mostrar configuração (SHOW_SETTINGS) | lib/agents/darwin-commands.ts:28,160 | lib/agents/darwin-commands.ts:29,161 | igual |  |
| C117 | Pedido não suportado (UNSUPPORTED) | lib/agents/darwin-commands.ts:28,160 | lib/agents/darwin-commands.ts:29,161 | igual |  |
| C118 | Comando de horário sem IA ("feche o dia às 20h", "pesquise às 9h", desativar) | lib/agents/schedule-command.ts:6-27; lib/agents/assistant-chat.ts:86 | lib/agents/assistant-chat.ts:88; lib/agents/schedule-command.ts:6-27 | igual |  |
| C119 | Sugerir/gravar metas semanais e mensais (só dono/gestor) | lib/agents/assistant-chat.ts:65-71 | lib/agents/assistant-chat.ts:67-73 | mudou de comportamento | Leitura de números passou a usar parseMoney (lib/agents/assistant-chat.ts:247); mesmo papel |
| C120 | Pergunta sobre pesquisa de hoje | lib/agents/assistant-chat.ts:592-604 | lib/agents/assistant-chat.ts:594-603 | igual | Texto reescrito, sem a data |
| C121 | Resumo do relatório semanal (conversão) | lib/agents/assistant-chat.ts:428,630 | lib/agents/assistant-chat.ts:428,629 | mudou de comportamento | O percentual de conversão agora vem de goalActuals (pode diferir do anterior) |
| C122 | Perguntas sobre empresa, o que merece atenção e rascunho de abordagem | lib/agents/assistant-chat.ts:49-110 | lib/agents/assistant-chat.ts:51-112 | igual |  |
| C123 | Guarda de papel: vendedor não altera configurações/metas pelo chat | app/api/agents/chat/route.ts:36; lib/agents/assistant-chat.ts:65,83 | app/api/agents/chat/route.ts:36; lib/agents/assistant-chat.ts:67,85 | igual |  |

### Fechamento do dia e relatório diário

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| C124 | Fechar o dia (POST /api/reports) no Painel | components/daily-close-control.tsx:17-32,73; app/(app)/page.tsx:250 | components/dashboard-actions.tsx:22-28,31; app/(app)/painel/page.tsx:260; components/use-daily-close.ts:39 | mudou de lugar | Menu "…" do Painel |
| C125 | Fechar o dia em Relatórios | components/daily-close-control.tsx:73; app/(app)/relatorios/page.tsx:121 | components/daily-close-control.tsx:30; app/(app)/relatorios/page.tsx:156 | igual |  |
| C126 | "Dia fechado" + Abrir relatório de hoje | components/daily-close-control.tsx:59-61 | components/daily-close-control.tsx:26-28; components/dashboard-actions.tsx:32-36 | igual |  |
| C127 | Reabrir dia (confirmar / manter fechado) | components/daily-close-control.tsx:62-72 | components/daily-close-control.tsx:29,35-41; components/dashboard-actions.tsx:39-45 | mudou de comportamento | Agora só dono/gestor; vendedor perdeu a ação (API 403: app/api/reports/route.ts:288) |
| C128 | Baixar PDF diário | components/daily-report-view.tsx:69 | components/daily-report-view.tsx:43 | igual |  |
| C129 | Link para o Painel | components/daily-report-view.tsx:70 (href /) | components/daily-report-view.tsx:44 (href /painel) | igual |  |
| C130 | Navegação de período | components/daily-report-view.tsx:74 | components/daily-report-view.tsx:47 | igual |  |
| C131 | Fechado às HH:MM e aviso de lotes importados | components/daily-report-view.tsx:81-82 | components/daily-report-view.tsx:52-53 | igual |  |
| C132 | Resumo: 9 indicadores | components/daily-report-view.tsx:86-94 | components/daily-report-view.tsx:56-64 | igual | Centavos aparecem quando há; nota quando conversão >100% |
| C133 | Atividades por canal (abordagens, ganhos) | components/daily-report-view.tsx:101-105 | components/daily-report-view.tsx:70-74 | igual |  |
| C134 | Desempenho da equipe | components/daily-report-view.tsx:107-113 | components/daily-report-view.tsx:76-82 | igual |  |
| C135 | Ações do dia (hora, tipo, empresa, autor, canal, nota) | components/daily-report-view.tsx:119-128 | components/daily-report-view.tsx:87-96 | igual |  |
| C136 | Fechamentos recentes (/relatorios?period=day&date=) | components/daily-report-view.tsx:134-144 | components/daily-report-view.tsx:100-108 | igual |  |
| C137 | Parâmetros ?period ?date ?start | app/(app)/relatorios/page.tsx:51-52 | app/(app)/relatorios/page.tsx:55,59 | igual |  |
| C138 | PDF: identificadores dos lotes importados ("Lote: …") e id do indicador personalizado | app/api/reports/route.ts:137,139,189 | app/api/reports/route.ts:127-129,178 | SUMIU | PDF mostra só a quantidade de lotes e "Indicador personalizado 1, 2…" |

### Acesso às telas

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| C139 | Pesquisa no menu lateral/celular | components/mobile-navigation.tsx:26,34 | components/destinations.ts:33 | igual |  |
| C140 | Darwin no menu do celular (barra inferior) | components/mobile-navigation.tsx:36 | components/destinations.ts:35; components/mobile-navigation.tsx:14,131-133 | mudou de lugar | No celular saiu da barra; fica em "Mais" (e ícone no topo abre o chat) |
| C141 | Painel > botão para Pesquisa | app/(app)/page.tsx:243 | app/(app)/painel/page.tsx:257 | igual |  |

### APIs

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| C142 | GET /api/search (niche, region, city, national, country, businessName, includeWorked, phoneOnly, digitalPresence, minScore, maxScore, searchId) | app/api/search/route.ts:73 | app/api/search/route.ts:74 | mudou de comportamento | Busca paga por nome tem limite diário por empresa (20 padrão): 429 (route.ts:165; lib/paid-search.ts:4). Mesmos parâmetros |
| C143 | POST /api/search/contacts | app/api/search/contacts/route.ts:19 | app/api/search/contacts/route.ts:19 | igual |  |
| C144 | POST /api/research/dismissals | app/api/research/dismissals/route.ts:8 | app/api/research/dismissals/route.ts:13 | mudou de comportamento | Aceita também name, phone, address e ids fsq/apify/OSM/manual (antes só overture/; descartar outras fontes dava 400) |
| C145 | GET /api/agents/campaigns (scope=autonomous-today) | app/api/agents/campaigns/route.ts:53 | app/api/agents/campaigns/route.ts:55 | igual | Ganha shortfall/explanation; descartadas não ocupam vaga |
| C146 | POST /api/agents/campaigns | app/api/agents/campaigns/route.ts:105 | app/api/agents/campaigns/route.ts:109 | mudou de comportamento | Se as áreas falharem e houver outra fonte, cria mesmo assim; o 422 "nenhuma área" saiu |
| C147 | POST /api/agents/campaigns/resume-today | app/api/agents/campaigns/resume-today/route.ts:6 | app/api/agents/campaigns/resume-today/route.ts:6 | mudou de comportamento | Mesmo arquivo; regra nova: até 6 rodadas, 30 min entre elas, reinicia travada, retoma falta mesmo com rotina desligada para pedidos do chat, novos reasons (lib/agents/resume-incomplete-daily-campaign.ts:10-38) |
| C148 | POST /api/agents/candidates/[id]/promote (confirmIdentityReview) | app/api/agents/candidates/[id]/promote/route.ts:12 | app/api/agents/candidates/[id]/promote/route.ts:12 | igual |  |
| C149 | PATCH /api/agents/candidates/[id]/discard (discard+reason / restore) | app/api/agents/candidates/[id]/discard/route.ts:14 | app/api/agents/candidates/[id]/discard/route.ts:14 | igual |  |
| C150 | POST /api/agents/chat | app/api/agents/chat/route.ts:20 | app/api/agents/chat/route.ts:20 | igual |  |
| C151 | GET /api/agents/next-actions | app/api/agents/next-actions/route.ts:25 | app/api/agents/next-actions/route.ts:25 | igual |  |
| C152 | POST /api/agents/next-actions | app/api/agents/next-actions/route.ts:68 | app/api/agents/next-actions/route.ts:68 | igual |  |
| C153 | GET /api/agents/runs | app/api/agents/runs/route.ts:12 | app/api/agents/runs/route.ts:13 | igual |  |
| C154 | POST /api/agents/runs | app/api/agents/runs/route.ts:25 | app/api/agents/runs/route.ts:26 | mudou de comportamento | Limite diário passa a contar pelo dia de São Paulo |
| C155 | POST /api/agents/actions/[id]/decision | app/api/agents/actions/[id]/decision/route.ts:13 | app/api/agents/actions/[id]/decision/route.ts:13 | igual |  |
| C156 | GET /api/agents/settings | app/api/agents/settings/route.ts:11 | app/api/agents/settings/route.ts:11 | igual |  |
| C157 | PATCH /api/agents/settings (só dono/gestor) | app/api/agents/settings/route.ts:17 | app/api/agents/settings/route.ts:17 | igual |  |
| C158 | GET/POST /api/messaging/messages (?leadId) | app/api/messaging/messages/route.ts:16,24 | app/api/messaging/messages/route.ts:16,24 | igual |  |
| C159 | POST /api/messaging/messages/[id]/approve | app/api/messaging/messages/[id]/approve/route.ts:4 | app/api/messaging/messages/[id]/approve/route.ts:4 | igual |  |
| C160 | POST /api/messaging/messages/[id]/send | app/api/messaging/messages/[id]/send/route.ts:6 | app/api/messaging/messages/[id]/send/route.ts:6 | igual |  |
| C161 | POST /api/messaging/suppression | app/api/messaging/suppression/route.ts:11 | app/api/messaging/suppression/route.ts:11 | igual |  |
| C162 | POST /api/webhooks/messaging | app/api/webhooks/messaging/route.ts:6 | app/api/webhooks/messaging/route.ts:6 | igual |  |
| C163 | GET /api/cron/autonomous-prospecting | app/api/cron/autonomous-prospecting/route.ts:6 | app/api/cron/autonomous-prospecting/route.ts:6 | mudou de comportamento | Handler igual; a lógica mudou: rotina desligada não descarta pedidos do chat; várias empresas em paralelo com timeout (lib/agents/autonomous-prospecting-cron.ts) |
| C164 | GET /api/cron/autonomous-prospecting-retry | app/api/cron/autonomous-prospecting-retry/route.ts:1 | app/api/cron/autonomous-prospecting-retry/route.ts:1 | igual |  |
| C165 | GET /api/cron/autonomous-prospecting-hour/[hour] | app/api/cron/autonomous-prospecting-hour/[hour]/route.ts:7 | app/api/cron/autonomous-prospecting-hour/[hour]/route.ts:8 | mudou de comportamento | Acrescenta envio de avisos; falha no fechamento não derruba a pesquisa |
| C166 | GET /api/cron/crm-lifecycle | app/api/cron/crm-lifecycle/route.ts:7 | app/api/cron/crm-lifecycle/route.ts:7 | igual |  |
| C167 | GET /api/cron/follow-up-cadence | app/api/cron/follow-up-cadence/route.ts:6 | app/api/cron/follow-up-cadence/route.ts:6 | mudou de comportamento | Handler igual; ação pendente agora adia a cadência 1 dia útil em vez de pausar (lib/agents/specialists/follow-up.ts:20-22,48-52) |
| C168 | vercel.json: 26 crons (lifecycle, cadence, 24 horas) | vercel.json | vercel.json | igual |  |

## Metas, importadores e relatórios

Antigo = origin/main; atual = HEAD. Abreviações: GF=app/(app)/metas/goal-form.tsx; GC=metas/goal-center.tsx; MP=metas/page.tsx; CM=metas/custom-goal-metrics.tsx; GI=metas/goal-importer.tsx; RI=metas/result-importer.tsx; AC=metas/actions.ts; RP=app/(app)/relatorios/page.tsx; DV=components/daily-report-view.tsx; API=app/api/reports/route.ts; MI=app/api/metric-imports/route.ts; MIB=app/api/metric-imports/[batchId]/route.ts. Papel "D/G" = dono e gestor. Verificação estática (sem rodar o sistema).


### Metas: página e abas

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| D1 | Título, subtítulo da página | MP:61-64 | MP:70-73 | igual | texto reescrito |
| D2 | Link "Ver relatórios" | MP:65 | GF:318 (menu ...) | mudou de lugar | todos os papéis |
| D3 | Texto "Período da equipe / Escolha o ciclo que deseja configurar" | GC:72-73 | - | SUMIU | só texto explicativo |
| D4 | Abas Semanal/Mensal | GC:75-85 | GC:76-87 | igual |  |
| D5 | Lembrar período escolhido (localStorage) | GC:50-67 | GC:56-73 | igual |  |
| D6 | Carga de metas, realizados e resultados importados dos dois ciclos | MP:17-58 | MP:23-64 | igual | novo redirect /login sem sessão (MP:21) |

### Metas: ciclo

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| D7 | "Ciclo atual / Jornada do ciclo" + descrição | GF:337-339 | GF:353 | mudou de comportamento | vira o título "Metas semanais/mensais da equipe"; texto sai |
| D8 | Dias restantes | GF:343 | GF:354 | igual |  |
| D9 | Datas de início e fim do ciclo | GF:362-363,387 | GF:354 | igual |  |
| D10 | Barra de linha do tempo e % do período percorrido | GF:356-368 | GF:358-361 | igual |  |
| D11 | "Virada automática às segundas-feiras" | GF:379-380 | GF:361 | igual |  |
| D12 | Campo "Dia de início do ciclo mensal" (1-31) e prévia das datas | GF:371-378 | GF:363-368 | mudou de comportamento | D/G editam; vendedor vê só o texto. Antes via o campo, mas o servidor recusava |
| D13 | Botão "Encerrar ciclo" | GF:344-350 | GF:321 (menu), 141-148 | mudou de lugar | só D/G; ocupado agora mostra aviso em vez de botão desabilitado |
| D14 | Diálogo de confirmação (Cancelar, confirmar, Esc, clique fora, erro) | GF:547-571 | GF:442-455; components/ui/sheet.tsx | igual | ganhou botão X |
| D15 | Action closeGoalCycle (arquiva, abre novo ciclo, move lotes importados) | AC:213 | AC:221-290 | igual | mover lotes agora em lib/metric-imports.ts:283 |

### Metas: alvos padrão

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| D16 | Realizado, alvo e edição: Abordagens | GF:30-64, 425-475 | GF:34-65, 390-412; resumo components/charts/goal-charts.tsx:38-103 | mudou de comportamento | sem botão lápis: D/G veem o campo sempre aberto; vendedor só lê |
| D17 | Realizado, alvo e edição: Interesses | GF:30-64, 425-475 | GF:34-65, 390-412; resumo components/charts/goal-charts.tsx:38-103 | mudou de comportamento | sem botão lápis: D/G veem o campo sempre aberto; vendedor só lê |
| D18 | Realizado, alvo e edição: Reuniões | GF:30-64, 425-475 | GF:34-65, 390-412; resumo components/charts/goal-charts.tsx:38-103 | mudou de comportamento | sem botão lápis: D/G veem o campo sempre aberto; vendedor só lê |
| D19 | Realizado, alvo e edição: Propostas enviadas | GF:30-64, 425-475 | GF:34-65, 390-412; resumo components/charts/goal-charts.tsx:38-103 | mudou de comportamento | sem botão lápis: D/G veem o campo sempre aberto; vendedor só lê |
| D20 | Realizado, alvo e edição: Follow-ups concluídos (agora "Retornos") | GF:30-64, 425-475 | GF:34-65, 390-412; resumo components/charts/goal-charts.tsx:38-103 | mudou de comportamento | sem botão lápis: D/G veem o campo sempre aberto; vendedor só lê |
| D21 | Realizado, alvo e edição: Vendas fechadas | GF:30-64, 425-475 | GF:34-65, 390-412; resumo components/charts/goal-charts.tsx:38-103 | mudou de comportamento | sem botão lápis: D/G veem o campo sempre aberto; vendedor só lê |
| D22 | Realizado, alvo e edição: Receita de vendas | GF:30-64, 425-475 | GF:34-65, 390-412; resumo components/charts/goal-charts.tsx:38-103 | mudou de comportamento | sem botão lápis: D/G veem o campo sempre aberto; vendedor só lê |
| D23 | Realizado, alvo e edição: MRR (agora "Mensalidade (MRR)") | GF:30-64, 425-475 | GF:34-65, 390-412; resumo components/charts/goal-charts.tsx:38-103 | mudou de comportamento | sem botão lápis: D/G veem o campo sempre aberto; vendedor só lê |
| D24 | Realizado, alvo e edição: Taxa de conversão | GF:30-64, 425-475 | GF:34-65, 390-412; resumo components/charts/goal-charts.tsx:38-103 | mudou de comportamento | sem botão lápis: D/G veem o campo sempre aberto; vendedor só lê |
| D25 | Lápis/X para abrir e fechar a edição de cada alvo | GF:465-473 | - | mudou de lugar | não é mais necessário: campo sempre aberto |
| D26 | Barra e % de progresso por meta padrão | GF:477-490 | GF:372-375; goal-charts.tsx:64,92-108 | mudou de comportamento | anéis no cartão "Como estamos"; usa a meta salva, não acompanha o que está sendo digitado |
| D27 | Títulos dos grupos Prospecção/Avanço/Receita | GF:419-423 | GF:387-388 | igual |  |
| D28 | Descrições e ícones dos três grupos | GF:35-63, 421-422 | - (descrição declarada em GF:38,47,58, não renderizada) | SUMIU | decorativo/explicativo |
| D29 | Botão "Salvar metas" | GF:391-393 | GF:431-439 | mudou de comportamento | fica fixo quando há mudança; não desabilita durante salvamento de indicador; só D/G |
| D30 | saveWeeklyGoal: 9 campos + customGoals; guarda canManage | AC:48 | AC:49-73 | igual |  |
| D31 | saveMonthlyGoal: idem + monthlyStartDay | AC:74 | AC:75-125 | mudou de comportamento | ao mudar o dia, os lotes importados do ciclo agora acompanham as novas datas (AC:109-115) |
| D32 | Validação dos alvos (inteiros>0, dinheiro>0, conversão 1-100, dia 1-31) | GF:449-455,375 + lib/goal-input.ts | lib/goal-input.ts:10-28; AC:86-89; GF:341 (noValidate) | mudou de comportamento | dinheiro aceita "1.500,50"; validação nativa do navegador desligada, o servidor valida as mesmas regras |
| D33 | Mensagem de status (salvo/erro/texto padrão) | GF:541-545 | GF:432-434 | mudou de comportamento | vendedor não vê (bloco só D/G) |

### Metas: indicadores personalizados

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| D34 | Adicionar indicador (limite 30) | GF:412-414 | GF:383, 267-276 | igual | só D/G (antes vendedor clicava e o servidor recusava) |
| D35 | Autosave ao sair do campo e ao trocar tema (saveCustomGoalsForCycle) | GF:199-227,273-287; CM:71-78 | GF:177-205,251-265; CM:83-90; AC:127-162 (antigo AC:119) | igual |  |
| D36 | Nome, realizado/alvo, unidade, origem, barra e % | CM:81-111 | CM:91-100 | mudou de comportamento | anel no lugar da barra; se a origem é do funil, o resultado importado não é mais somado duas vezes (CM:53-54) |
| D37 | Editar / fechar edição | CM:100-102 | CM:102-104 | igual | D/G. Vendedor não abre mais o editor (antes via ícone, origem e demais campos) |
| D38 | Excluir indicador | CM:97-99 | CM:105-107 | igual | D/G |
| D39 | Campo Nome (80) | CM:118 | CM:117 | igual |  |
| D40 | Campo Tema | CM:122 | CM:121 | igual |  |
| D41 | Campo Ícone | CM:128 | CM:127 | igual |  |
| D42 | Campo Unidade (24) | CM:134 | CM:133 | igual |  |
| D43 | Campo Origem do progresso (manual + 9 do CRM) | CM:138 | CM:137 | igual |  |
| D44 | Campo Meta | CM:145 | CM:144 | igual | R$ usa campo de dinheiro |
| D45 | Campo Progresso (só manual) | CM:149 | CM:148 | igual | R$ usa campo de dinheiro |
| D46 | Aviso "Atualizado pelo CRM neste ciclo" | CM:154 | CM:153 | igual | "funil" |
| D47 | Seções extras Veículos/Operação/Outros | GF:508-537 | GF:418-429 | igual |  |
| D48 | Descrições e ícones das seções extras | GF:509-515 | - (GF:419 usa só label) | SUMIU | explicativo |
| D49 | Excluir sessão (window.confirm) | GF:517,311-324 | GF:423, 289-302 | igual | D/G |
| D50 | Voltar ao padrão (removeImportedPdfGoals) | GF:403-411,252-271 | GF:320 (menu), 230-249; AC:188-219 (antigo AC:180) | mudou de lugar | D/G |
| D51 | Limpeza automática de indicadores redundantes | GF:193-197 | GF:171-175; AC:164-186 (antigo AC:156) | igual | agora só dispara para D/G |

### Metas: importador de metas (PDF)

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| D52 | Painel "Importar metas de PDF" sempre visível | GF:331; GI:151-165 | GF:315 (menu), 344-347; GI | mudou de lugar | D/G; abre pelo menu; botão "Fechar a importação" novo |
| D53 | Selecionar/trocar PDF, leitura local, nome do arquivo | GI:163,170 | GI (mesma estrutura) | igual |  |
| D54 | Aplicar direto quando só há metas padrão; revisão quando há personalizadas | GI:72-89 | GI (lógica inalterada) | igual |  |
| D55 | Mensagens de leitura, erro, aviso e "Metas aplicadas" | GI:167-172,235 | GI (mesma estrutura) | igual |  |
| D56 | Revisão: nome, meta, progresso inicial | GI:180,184,187 | GI (mesmos aria-label) | igual | valores em R$ aceitam formato brasileiro |
| D57 | Revisão: destino (personalizado + 9 métricas), unidade, grupo, ícone | GI:193-211 | GI (mesmos selects) | igual |  |
| D58 | Remover sugestão / Adicionar outra / Fechar revisão / Aplicar e salvar / Revisar sugestões | GI:214-233 | GI (mesmos botões) | igual |  |
| D59 | Parser do PDF de metas (lib/goal-pdf.ts, read-goal-pdf.ts) | lib/goal-pdf.ts:14-20 | lib/goal-pdf.ts:18 | igual | só novos apelidos "Mensalidade" |

### Importador de resultados (PDF), dentro de Relatórios

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| D60 | Acesso ao importador | RP:130 (topo, todos os papéis) | RP:178 (fim da página, só D/G); GF:316; components/report-actions.tsx:15-18; #importar | mudou de comportamento | vendedor perdeu o importador |
| D61 | Selecionar PDF e leitura local | RI:141 | RI:169 | igual | D/G |
| D62 | Início e fim do período | RI:148-149 | RI:176-177 | igual |  |
| D63 | Indicador / descrição | RI:154 | RI:182 | igual |  |
| D64 | Contabilizar como (9 métricas ou personalizado) | RI:155-161 | RI:183-189 | igual |  |
| D65 | Valor realizado | RI:162 | RI:190 | igual | R$ aceita formato brasileiro |
| D66 | Remover linha | RI:163 | RI:191 | igual |  |
| D67 | Salvar / Confirmar lote adicional (409) | RI:99-124,168 | RI:113-139,196 | mudou de comportamento | avisa quando o lote foi somado ao ciclo em andamento; atualiza a tela (router.refresh) |
| D68 | Lista "Importações salvas" (arquivo, período, linhas) | RI:174-180 (todos os papéis) | RI:151-157,202-209 (só D/G) | mudou de comportamento | vendedor não vê mais; mostra 3 e recolhe o resto |
| D69 | Remover lote | RI:126-131,178 (window.confirm) | RI:141-148,212-218 (janela própria) | mudou de comportamento | só D/G |
| D70 | Parser do PDF de resultados | lib/result-pdf.ts:24 | lib/result-pdf.ts:24 | igual | apelido novo |

### API metric-imports

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| D71 | GET /api/metric-imports (qualquer usuário logado) | MI:4-7 | MI:5-8 | igual |  |
| D72 | POST: fileName, periodStart, periodEnd, rows[], confirmAdditional; 200/201/400/401/409/500 | MI:9-31 | MI:10-33 | mudou de comportamento | 403 para vendedor (MI:13) |
| D73 | Período gravado no POST | lib/metric-imports.ts:173-197 | lib/metric-imports.ts:151-190,217-231 | mudou de comportamento | relatório em andamento que cobre o início do ciclo é gravado com as datas do ciclo; duplicado detectado só pelo hash |
| D74 | DELETE /api/metric-imports/[batchId]; 400/401/404 | MIB:4-11 | MIB:5-14 | mudou de comportamento | 403 para vendedor (MIB:8) |

### Relatórios: navegação e parâmetros

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| D75 | Título/descrição | RP:119 | RP:114 | igual | texto |
| D76 | Baixar PDF semanal/mensal | RP:116,119 | RP:101,114 | igual |  |
| D77 | Link "← Painel" | RP:119 (href /) | components/report-actions.tsx:20 (menu, /painel) | mudou de lugar |  |
| D78 | Abas Diário / Esta semana / Ciclo atual, bloqueio e "Abrindo..." | components/report-period-navigation.tsx:16-35 | mesmo arquivo:16-35; RP:115 | igual |  |
| D79 | Parâmetro period=day|week|month (padrão week) | RP:51-68 | RP:55-75 | igual |  |
| D80 | Parâmetro date=AAAA-MM-DD | RP:45-59 | RP:49-65 | igual |  |
| D81 | Parâmetro start=ISO (ciclo salvo) | RP:28-32,70 | RP:77; lib/report-window.ts:14-18 | igual |  |
| D82 | Âncora #importar | - | RI:78-80; RP:178 | igual | novo (não existia) |
| D83 | Ciclo anterior / próximo / voltar ao atual | RP:122-126 | RP:119-123 | igual |  |
| D84 | Aviso "ciclo salvo não encontrado" | RP:127 | RP:124 | igual |  |
| D85 | Período analisado e "meta salva/sem meta" | RP:128 | RP:118 | igual |  |
| D86 | Aviso de lotes importados incluídos | RP:129 | RP:137 | igual |  |

### Relatórios: números e blocos (todos os papéis)

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| D87 | Abordagens (cartão, canal, membro, conversão, diário, PDF, JSON) | lib/reports.ts:129,247 | lib/reports.ts:127,260; lib/approach-loader.ts | mudou de comportamento | antes cada contato contava; agora cada empresa conta uma vez, na primeira abordagem (vale também para o realizado das Metas) |
| D88 | Interesses, Reuniões | RP:139-140 | RP:132-133 | mudou de comportamento | mesma posição lógica; agora usa também o registro antigo por nota quando não há histórico (lib/reports.ts stageEventsByLead) |
| D89 | Ganhos | RP:141 | RP:134 | igual |  |
| D90 | Conversão (+ "informada no PDF") | RP:142 | RP:103-109,135 | mudou de comportamento | uma casa decimal; explica quando passa de 100% |
| D91 | Receita vendida | RP:143 | RP:129 | igual | mostra centavos quando há |
| D92 | MRR | RP:144 | RP:130 | igual | "Mensalidade (MRR)" |
| D93 | Follow-ups concluídos, pendentes, vencidos, cancelados | RP:145-146,154 | RP:147-154 | mudou de lugar | um só bloco "Retornos", sem repetição |
| D94 | Por canal (canal, abordagens, ganhos, conversão, vazio) | RP:149 | RP:159-162 | mudou de lugar | recolhido, abre no clique |
| D95 | Funil atual (etapa, quantidade) | RP:150 | RP:166-168 | mudou de lugar | recolhido; o vazio antigo era inalcançável (lista sempre tem todas as etapas) |
| D96 | Por membro (nome, abordagens, interesses, reuniões, vendas, receita) | RP:153 | RP:163-165 | mudou de lugar | recolhido; sem nome mostra "Membro da equipe" em vez do id |
| D97 | Resumo de anotações (total + 8) | RP:157 | RP:169-171 | mudou de lugar | recolhido |
| D98 | Pontos de atenção (mensagem + base) | RP:158 | RP:142-144 | igual |  |
| D99 | Meta realizado x alvo, 9 métricas com barra e % | RP:132-134; components/team-goal-progress.tsx | RP:172-175; team-goal-progress.tsx:25-47 | mudou de lugar | recolhido "Meta deste período" |
| D100 | Rótulo "Ciclo semanal/mensal da equipe" | RP:133 | - | SUMIU | ao ver um ciclo passado nenhuma aba fica marcada (RP:115) e a tela não diz se é semanal ou mensal |
| D101 | Link "Editar metas" | RP:133 | RP:174; report-actions.tsx:19 | mudou de lugar |  |
| D102 | Animação dos cartões (ReportsMotionCard) | components/reports-motion-surface.tsx:21-31 | - | SUMIU | só visual |

### Fechamento diário e relatório diário

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| D103 | Fechar o dia (POST), todos os papéis | components/daily-close-control.tsx:22,73 | components/use-daily-close.ts:25,39; daily-close-control.tsx:30; RP:156 | igual |  |
| D104 | "Dia fechado" + Abrir relatório de hoje | daily-close-control.tsx:61 | daily-close-control.tsx:27-28 | igual |  |
| D105 | Reabrir dia (DELETE) com confirmação / Manter fechado | daily-close-control.tsx:39,62-68 (todos) | daily-close-control.tsx:29,34-40 (canReopen=D/G) | mudou de comportamento | vendedor não reabre mais |
| D106 | Cabeçalho com data e Baixar PDF do dia | DV:65-69 | DV:41-43 | igual |  |
| D107 | Link Painel | DV:70 | DV:44 | igual | /painel |
| D108 | Fechado às, aviso de lotes, estado "não foi fechado" | DV:81-82,130-132 | DV:52-53,98 | igual |  |
| D109 | Resumo do dia: Abordagens | DV:86 | DV:56 | igual |  |
| D110 | Resumo do dia: Interesses | DV:87 | DV:57 | igual |  |
| D111 | Resumo do dia: Reuniões | DV:88 | DV:58 | igual |  |
| D112 | Resumo do dia: Propostas enviadas | DV:89 | DV:59 | igual |  |
| D113 | Resumo do dia: Vendas | DV:90 | DV:60 | igual |  |
| D114 | Resumo do dia: Receita vendida | DV:91 | DV:61 | igual |  |
| D115 | Resumo do dia: MRR | DV:92 | DV:62 | igual |  |
| D116 | Resumo do dia: Follow-ups concluídos | DV:93 | DV:63 | igual |  |
| D117 | Resumo do dia: Conversão | DV:94 | DV:64 | igual |  |
| D118 | Atividades por canal | DV:99-106 | DV:69-75 | igual |  |
| D119 | Desempenho da equipe (nome, abordagens, interesses, receita) | DV:107-114 | DV:76-83 | igual |  |
| D120 | Ações do dia (hora, tipo, empresa, autor, canal, nota) | DV:117-129 | DV:86-97 | igual | nota antiga reescrita com os termos novos |
| D121 | Fechamentos recentes (link date=, data, abordagens) | DV:134-144 | DV:100-109 | igual |  |

### Erro e carregamento

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| D122 | Erro: mensagem + Tentar novamente + liberar abas | relatorios/error.tsx:6-19 | relatorios/error.tsx:8-15; app/(app)/error.tsx | mudou de comportamento | tela genérica; some "Relatórios indisponíveis"; ganha "Ir para o início" |
| D123 | Esqueleto de carregamento com abas | relatorios/loading.tsx:15-42 | relatorios/loading.tsx:12-30 | igual |  |

### API /api/reports

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| D124 | GET format=pdf&period=day&date= (401/400/404) | API:221-238,265-270 | API:211-228,255-260 | igual |  |
| D125 | GET format=pdf&period=week|month&from=&to= (instantes ISO, faixa validada) | API:240-263 | API:230-253 | igual |  |
| D126 | GET JSON from=&to= (AAAA-MM-DD) -> report + recommendations | API:272-279 | API:262-269 | mudou de comportamento | mesmo formato; abordagens contadas uma vez por empresa; conversão por canal com 4 casas |
| D127 | POST (fecha o dia) | API:282-292 | API:272-282 | igual | qualquer logado |
| D128 | DELETE (reabre o dia; 404/500) | API:294-305 | API:284-297 | mudou de comportamento | 403 para vendedor (API:288) |

### Conteúdo do PDF

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| D129 | PDF diário: seções Importados, Resumo, Canal, Equipe, Ações | API:130-167 | API:121-155 | igual | textos/plurais; canal sem abordagem diz "sem taxa de conversão"; marca "ARVELLO APPROACH" (lib/report-pdf.ts:84) |
| D130 | PDF: identificadores dos lotes ("Lote: <id>") | API:137,189 | - | SUMIU | fica só a contagem de lotes (diário, semanal e mensal) |
| D131 | PDF diário: id de cada indicador personalizado importado | API:139 | API:129 | mudou de comportamento | vira "Indicador personalizado 1, 2..." |
| D132 | PDF semanal/mensal: Meta, Resumo, Canal, Funil, Membro, Anotações, Atenção | API:169-219 | API:157-209 | igual | conversão com 1 casa; mesmos campos |
| D133 | PDF semanal/mensal: "Motivos de perda" | - | API:191-193 | igual | novo |

Total: 133 itens.

## Financeiro, equipe e configurações

Antigo = origin/main; Atual = HEAD. Conferência estática (sem executar). "D/G" = dono e gestor; "V" = vendedor. Abreviações: fin = app/(app)/financeiro/page.tsx; eq = app/(app)/equipe/page.tsx; tl = app/(app)/equipe/team-list.tsx; eqa = app/(app)/equipe/actions.ts; cfg = app/(app)/configuracoes/page.tsx; st = components/settings-tabs.tsx; csf = components/commercial-settings-form.tsx; cf = components/company-form.tsx; aps = components/autonomous-prospecting-settings.tsx; pf = components/profile-form.tsx; psp = components/password-settings-panel.tsx; shell = components/app-shell.tsx; mob = components/mobile-navigation.tsx.

### Financeiro (/financeiro, sem parâmetros de URL)

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| E1 | Chegar na tela (menu lateral e "Mais" do celular), todos os papéis | shell:58-66; mob:23 | components/destinations.ts:36; shell:103-104; mob:131-151 | mudou de lugar | Sem filtro de papel nos dois |
| E2 | Ciclo mensal (início e fim) | fin:19-27 | lib/finance.ts:22-42,54 | mudou de comportamento | Ciclo salvo em Metas (inclusive fechado à mão) passa a valer sobre o dia inicial configurado |
| E3 | Vendas no ciclo e nº de negócios | fin:53 | fin:43; lib/finance.ts:57-72 | mudou de comportamento | Soma clientes "ganho" sem evento de venda e resultados importados; janela vai até o fim do ciclo |
| E4 | MRR vendido no ciclo | fin:54 | fin:44 | mudou de comportamento | Mesma ampliação de fontes; rótulo "Mensalidade (MRR)..." |
| E5 | MRR em negócios ganhos (histórico) | fin:36,55 | fin:45; lib/sales.ts:8-14 | mudou de comportamento | Inclui clientes sem evento; corte no fim do ciclo (antes: agora). Não inclui importados |
| E6 | Ticket médio do ciclo | fin:47,56 | fin:46 | mudou de comportamento | Inclui importados e clientes no numerador e no divisor |
| E7 | Gráfico "Vendas por ciclo", 6 ciclos com valor | fin:61-70 | fin:53-62 | mudou de comportamento | Barras horizontais com intervalo de datas (antes mês abreviado), agora também negócios e MRR por ciclo; sem venda nenhuma mostra só a frase |
| E8 | Lista de negócios do ciclo (empresa, data, valor, MRR) | fin:37-41,72-80 | fin:66-74,82-89 | mudou de comportamento | 12 + "Ver os outros N" (antes só 12); inclui clientes registrados; data dd/mm/aaaa |
| E9 | "Números da empresa": capital, lucro mensal, clientes; Salvar (só D/G) | fin:45,59; cf(antigo):30-47,62-69 | fin:31,76; cf:65-78 | mudou de lugar | Foi para o fim da página; mesma action saveCompanyAction e mesma guarda |
| E10 | Validação dos valores em R$ (vale também para E38) | cf(antigo):32-36 | cf:39; lib/company-fields.ts:10-19 | mudou de comportamento | Texto ilegível é recusado com mensagem; "1500.50" agora é lido como 1500,50 |
| E11 | Avisos de que é contrato, não recebimento/caixa; impostos e custos não calculados | fin:51,82 | fin:38,78 | igual | Texto ajustado; cita importados |
| E12 | Título da tela | fin:51 ("Faturamento registrado") | fin:38 ("Financeiro") | mudou de comportamento | Só texto |

### Equipe (/equipe?error=)

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| E13 | Chegar na tela (menu, "Mais") | shell:58-66; mob:29 | components/destinations.ts:38; shell:103-104; mob:131-151 | mudou de lugar | Também no comando de busca "Convidar pessoa" (lib/command-search.ts:21, só D/G) |
| E14 | ?error=forbidden / owner-only / last-owner / self / outro | eq:13-18,29 | eq:12-17,32 | igual | |
| E15 | Nome da empresa no cabeçalho | eq:28 | eq:31 | igual | |
| E16 | Lista: avatar, nome, "você", e-mail (todos) | eq:38-47 | eq:34; tl:22-30,60-63 | igual | Título ganhou contagem |
| E17 | Função de cada membro | eq:51 (select, D/G), :64 (etiqueta, V) | tl:66-68 | mudou de lugar | Texto para todos |
| E18 | Mudar função (inclusive a própria) | eq:49-55; eqa:23-27 | tl:46-51,69-72; eqa:23-27 | mudou de comportamento | Menu "..." aplica na hora, sem botão Salvar; toast com Desfazer. Guardas iguais (lib/team.ts) |
| E19 | Remover membro com confirmação (D/G, não a si) | eq:56-63; eqa:29-31 | tl:53-58,71,77-87; eqa:29-31 | mudou de comportamento | Agora também troca o link de convite e apaga avisos push do removido (lib/team.ts:38-48); ganhou Desfazer/Reativar |
| E20 | Ver e copiar o link de convite (D/G) | eq:25,31-34; components/invite-link.tsx:9-12 | eq:28,36-37; components/invite-link.tsx:11-13 | igual | Selecionar ao focar mantido |
| E21 | Gerar link novo (D/G) | eq:35; eqa:33-35 | eq:38; tl:107-115; eqa:37-39 | igual | Ganhou toast |
| E22 | Aviso "quem se cadastrar entra como vendedor" | eq:33 | eq:36 | igual | |
| E23 | Descrição das três funções | eq:69-71; lib/roles.ts:4-8 | eq:43-48; lib/roles.ts:4-8 | mudou de comportamento | Só o texto do Vendedor (descarta e recupera, sem excluir) |
| E24 | Entrar pelo convite /convite/[token] (+?error=) | app/convite/[token]/page.tsx:7-17; lib/signup.ts:33-55 | app/convite/[token]/page.tsx:9-19; lib/signup.ts:40-70 | mudou de comportamento | Mesmo papel (vendedor); novo limite de 20 cadastros/h por origem e aviso a quem já está logado |

Metas por membro: não existiam no antigo (metas só da equipe, ownerId de equipe em metas/page.tsx:21 e metas/actions.ts). Nada a comparar.

### Configurações: acesso e abas

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| E25 | Abrir pelo desktop | shell:69 ("Meu perfil" no rodapé) | shell:115; também shell:119 -> account-switcher.tsx:71; busca destinations.ts:39 | mudou de lugar | |
| E26 | Abrir pelo avatar no topo do celular | mob:87-89 (um toque) | mob:62-64 -> account-switcher.tsx:71 | mudou de comportamento | O avatar abre a folha de Contas; Configurações fica a 2 toques |
| E27 | Abrir pelo "Mais" do celular | mob:172-175 | mob:155-158 | igual | |
| E28 | Voltar ao painel | cfg:58 (href "/") | cfg:109 (href "/painel") | mudou de lugar | Painel mudou de endereço |
| E29 | 4 abas por clique, setas, Home, End | st:48-61,95-107 (antigo) | st:30-43,54-73 | igual | |
| E30 | Evento atelier:open-settings volta para Conta | shell:21; st:42-46 | shell:42; st:24-28 | igual | |
| E31 | ?password=length/confirm/same/current abre Segurança | lib/settings-tabs.ts:3-6 | lib/settings-tabs.ts:3-7 | igual | Novos: blocked, updated; ?aba=automacao (único valor de aba) |
| E32 | Cartões-resumo (nome, e-mail, total de serviços, prazo de retorno) e resumos nas abas (pesquisa ativa/pausada, até N/dia) | st:63-68,95-134 (antigo) | pf:135-139; csf:109,169; cfg:134-143 | mudou de comportamento | Resumos sumiram; os dados estão dentro de cada aba. O total de serviços virou só "N ativos" |

### Aba Conta (todos)

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| E33 | Nome exibido (obrigatório, máx. 80) e Salvar perfil (saveProfileAction) | pf:114,124,135; configuracoes/actions.ts:17-42 | pf:114,135,141; actions.ts:17-42 | igual | Arquivo de actions sem alteração |
| E34 | Editar/Fechar foto; escolher arquivo (imagem, 12 MB, compressão 512px/240 KB) com salvamento automático (saveProfilePhotoAction, máx. 300 KB) | pf:13-57,77-109,119,128-132; actions.ts:44-66 | pf:14-58,78-110,121,128-132; actions.ts:44-66 | igual | |
| E35 | Foto/iniciais e e-mail de acesso | pf:116-117,134 | pf:118-119,136-139 | igual | |

### Aba Segurança (todos)

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| E36 | Alterar senha/Cancelar (expande formulário) e mensagens de erro | psp:14-19; cfg:38-43,74 | psp:11-20; cfg:67-73,116-117 | igual | |
| E37 | Trocar senha (atual, nova 8-128, confirmação, diferente da atual) | cfg:19-36,75-81 | cfg:37-65,118-123 | mudou de comportamento | Antes saía e ia a /login?password=updated; agora este aparelho continua logado. Limite de 5 tentativas/15 min, e-mail de aviso, outros aparelhos e push encerrados |

### Aba Comercial

Agora dividida em Empresa / Marca / Serviços / Mensagens / Retorno (components/commercial-parts.tsx:9-19). D/G abre em Empresa (catálogo a um clique a mais); V vê só Serviços e Retorno.

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| E38 | Dados da empresa (D/G): nome, nicho, o que fazem, tipos procurados, cidades, capital, lucro, clientes, empresas/dia; Salvar | cfg:55,83; cf(antigo):30-72; actions.ts:68-82 | cfg:101,126; cf:31-79; actions.ts:68-82 | mudou de lugar | Mesmas validações e limites; novo campo WhatsApp (lib/onboarding.ts:44-64); R$ como em E10 |
| E39 | Catálogo: nome, preço, cobrança, status, contagem de ativos, vazio | csf:115-137 | csf:109-122 | igual | Tabela virou lista; todos veem |
| E40 | Novo serviço (nome, preço, cobrança, escopo, entregáveis, restrições até 3000) -> POST /api/services (D/G) | csf:56-70,139-158 | csf:70-84,125-143 | mudou de comportamento | V não vê mais o formulário (antes via e levava 403). Preço aceita "1.500,50" (campo texto, sem min/max no HTML; API valida) |
| E41 | Editar serviço / Cancelar edição -> PATCH /api/services/[id] (D/G) | csf:72-83,132,156 | csf:86-97,118,140 | igual | Botão ausente para V |
| E42 | Arquivar serviço -> PATCH isActive:false (D/G) | csf:85-91,133 | csf:99-105,119 | igual | Botão ausente para V |
| E43 | Vendedor lê escopo, entregáveis e restrições dos serviços | csf:132 ("Editar" preenchia os campos, linhas 150-152), sem guarda na tela | csf:110-121 (canEdit=false, cfg:128) | SUMIU | V não tem mais onde ler esses três textos; a API GET ainda os devolve, mas nenhuma tela os mostra |
| E44 | Ver prazo de retorno (dias) | csf:161-164 | csf:168-169 (D/G); cfg:134-136 (V, só leitura) | igual | |
| E45 | Salvar intervalo (inteiro 1..MAX) -> PATCH /api/commercial-settings (D/G) | csf:93-106,161-166 | csf:147-172 | mudou de comportamento | V só lê (antes via o campo e levava 403). D/G igual |

### Aba Automação

| # | Ação/informação | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| E46 | Ligar/desligar, máx. por dia (5/10/15/20), horário de Brasília; Salvar -> PATCH /api/agents/settings (D/G) | aps:41-64,73-86,131 | aps:42-65,84-96,126 | igual | Mesmo corpo enviado |
| E47 | Modo sorteio/meus nichos; adicionar (botão/Enter, 2-80, até 10, sem repetido), remover, sugestões | aps:20-39,88-120 | aps:21-40,98-121 | igual | |
| E48 | Vendedor vê: ligada, empresas/dia, horário, nichos | cfg:84 (formulário completo, salvar dava 403) | cfg:138-143 (só leitura) | mudou de comportamento | Editar/salvar não aparece; nunca funcionou para V |
| E49 | "Próxima janela prevista: dia às HH:00" e nota de que começa em qualquer minuto da hora | aps:127-128,142-152 | aps:80-83,137-147 (só D/G) | SUMIU (para vendedor) | D/G igual; V não vê mais em nenhuma tela |
| E50 | Atalho do Darwin para a aba | não existia link com aba | components/agent-automation-control.tsx:45; autonomous-prospecting-panel.tsx:355 -> ?aba=automacao | igual (adição) | Só D/G |
| E51 | Pausar/retomar automações (em /agentes, mesma API, campo paused) | agent-automation-control.tsx:10-22 (botão para todos) | agent-automation-control.tsx:23-32,43 (D/G) | mudou de comportamento | V não vê o botão (antes levava 403); contagem de cadências e tarefas continua (:42) |

### APIs (arquivos de rota sem alteração entre origin/main e HEAD)

| # | Rota/método | Antigo | Atual | Veredito | Observação |
|---|---|---|---|---|---|
| E52 | GET /api/services (logado; só ativos) | app/api/services/route.ts:6-10 | mesmo | igual | |
| E53 | POST /api/services (D/G; name, price, billingType, isActive, scope, deliverables, restrictions; 400/403) | route.ts:12-22 | mesmo | igual | ver E59 |
| E54 | PATCH /api/services/[id] (D/G; parcial; 404) | app/api/services/[id]/route.ts:6-22 | mesmo | igual | ver E59 |
| E55 | GET /api/commercial-settings (logado) | app/api/commercial-settings/route.ts:7-10 | mesmo | igual | |
| E56 | PATCH /api/commercial-settings (D/G; followUpDelayDays) | route.ts:12-23 | mesmo | igual | ver E59 |
| E57 | GET /api/profile/avatar/[version] (só o próprio; 404) | app/api/profile/avatar/[version]/route.ts:6-20; layout.tsx:19 | mesmo; layout.tsx:30 | igual | |
| E58 | GET e PATCH /api/agents/settings (PATCH D/G; paused, prospectingEnabled, DailyLimit 1-20, Time HH:00, Niches) | app/api/agents/settings/route.ts:11-46 | mesmo | igual | ver E59 |
| E59 | Escrita do navegador (POST/PATCH e server actions) exige cabeçalho da conta da página | middleware.ts (antigo) sem guarda | middleware.ts:61-72; lib/account-page.ts:65-78 | mudou de comportamento | 409 "Você trocou de conta" se a aba é de outra conta; scripts sem Origin não mudam |

