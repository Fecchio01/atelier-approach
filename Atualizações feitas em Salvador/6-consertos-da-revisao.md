# Revisão final (origin/main...ticket/28, ponta 745b4a6): o que corrigir

## Funil, contato, propostas (confirmados no código)
1. Ciclo automático ignora o retorno marcado em "Como foi?". `lib/process-lead-lifecycle.ts` (automaticFollowUpRules) não consulta tarefa pendente. Regra decidida: não mover para Follow-up enquanto houver tarefa PENDENTE de WhatsApp, ligação ou `contact-return:` na empresa (vale também com ela vencida: já aparece em Hoje). Conferir dentro da transação.
2. "Respondeu" com data numa empresa em Follow-up (`lib/crm/contact-registration.ts`, `resumed` exige `!nextAt`): tem de ir para Em conversa (ou a etapa de retorno, se for posterior) e continuar com UM só retorno pendente na data escolhida. Concluir esse retorno não pode levar de volta para Abordado. Desfazer restaura tudo.
3. Cartão do funil soma a mensalidade duas vezes em proposta (`lib/crm-card.ts`, `lib/proposals/service.ts`: `saleValue` = avulso + mensal). Mostrar avulso + mensal/mês. Conferir se empresa ganha (Lead.saleValue) segue a mesma convenção antes de mexer; Financeiro e previsão não mudam.
4. Registrar contato puxa a data de tarefa manual distante. Regra decidida: só é "o retorno pendente" a tarefa automática (`contact-return:`, `cadence:`) ou a manual de WhatsApp/ligação que vence até o fim de hoje. Manual futura fica como está e o retorno novo é criado.
5. Contato registrado na Pesquisa não atualiza a lista (`components/lead-card.tsx`, `research-screen.tsx`): ao trocar de página e voltar, a empresa reaparece como nova.
6. Ficha abre com a intenção de outra empresa (`components/kanban-board.tsx`): a busca ⌘K não limpa `intent`. Limpar também ao fechar a ficha e ao mudar `focusedLeadId`.
7. Motivos de perda somem do relatório ao esvaziar a lixeira ou devolver para pesquisa (Activity em cascata).
8. "Marcar como abordada" (`app/api/leads/route.ts`) não grava `lastMeaningfulInteractionAt`.

## Padrões
9. Darwin chama etapas por outro nome (`leadStageLabel` em `components/agent-chat.tsx` e `lib/agents/assistant-chat.ts`): usar `stageLabels`.
(O resto do eixo padrões fica para depois de publicar.)

## Pesquisa, avisos e números
14. Aviso de retorno vencido (`lib/push/notify.ts:89`) só olha `FollowUp`; o retorno do "Como foi?" é `CrmTask` com `contact-return:`. Avisar também, sem duplicar.
15. Uma cidade com falha derruba o Foursquare inteiro (`workflows/prospecting.ts:414`, `:383`; `campaign-recovery.ts:86`). Regra decidida: depois de 3 falhas numa cidade, pular só ela e seguir para a próxima; a fonte só é indisponível quando 3 cidades diferentes seguidas falham (ou todas as que existem). Na rodada seguinte, a cidade que falhou vai para o fim da fila. O Google pago só entra depois disso.
16. Rotina com quantidade por nicho pode criar só parte das campanhas (`autonomous-prospecting-cron.ts:79-91`). Gravar todas antes de localizar/iniciar, e na hora seguinte completar os nichos do dia que faltam, sem repetir os criados.
17. Pedido do chat com lista curta ou fonte fora só é retomado depois do horário da rotina (`:62`). Ler os pedidos do chat antes desse corte, também com a rotina desligada.
18. Foursquare aceita empresa só com site e endereço na lista do dia (`prospecting.ts:430-437`): aplicar as mesmas duas faixas da linha 310 (spec, regras da lista).
19. `carriedCheckpoint` não grava `openBaseUnavailable`: a tela diz "não terminou" em vez de "não respondeu".
20. Pesquisa que trava perto da meia-noite fica RUNNING para sempre: encerrar a do dia anterior com o motivo, mantendo o que já achou.
21. "Propostas enviadas" falta no PDF diário (`api/reports/route.ts:132`) e no CSV (`export/sheets.ts:95`); `reports.ts:357` ainda diz "follow-ups".
Não mexer: limite de 5 complementos pagos por dia na rotina (custo; decisão do dono). O item do UPDATE pós-publicação já está no passo 10 do roteiro.

## Funções e informações que sumiram (inventário em .scratch/inventario.md; o dono exigiu "nada removido")
Trazer de volta no desenho atual (docs/design.md), discreto, sem recriar a tela antiga. Conferir cada um em origin/main antes.
22. Vendedor não lê mais escopo, entregáveis e restrições dos serviços: mostrar em leitura em Configurações > Serviços.
23. "Próxima janela" da pesquisa diária sumiu para o vendedor: linha em Rotina, no Darwin, para todos.
24. Empresa sugerida pelo Darwin: número do WhatsApp escrito, se é publicado ou vem do telefone, e aviso quando não há.
25. Pesquisa do dia: cidade ou região de cada campanha e a situação quando concluída ou cancelada, com o erro em palavras quando houver.
26. Metas: marca de "ritmo de hoje" (onde a equipe deveria estar): um traço no anel ou na barra do período, com legenda e texto para leitor de tela.
27. Relatórios: dizer "Ciclo semanal" ou "Ciclo mensal" também em ciclo passado.
28. Painel: o que cada número conta ("Contatos iniciados" etc.), com a regra atual: abordagem conta uma vez por empresa.
29. Darwin no celular: estado (pesquisando, pausado, com erro) legível também sem depender só da cor do ponto; ao menos no aria-label e dentro da tela dele.
30. Metas (`goal-form.tsx`, `noValidate`): campo numérico com texto inválido chega vazio e apaga o alvo sem avisar. Recusar com mensagem no campo e não salvar.
Fica como está (decidido pelo dono ou pelo desenho novo): vendedor sem excluir de vez, sem esvaziar lixeira, sem importar ou apagar resultados, sem reabrir o dia (reabrir apaga o relatório salvo); motivo obrigatório ao descartar; barra de rolagem do alto do funil; Darwin 3D só na tela dele; números de abordagem unificados.
