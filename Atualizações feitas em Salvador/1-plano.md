## Problem Statement

Quem usa o Arvello Approach encontra empresas para abordar, mas perde o fio depois do primeiro contato.

- O Darwin deixou de entregar a quantidade diária configurada: em vez de 10 ou 15 empresas, chega a trazer uma.
- O sistema não mostra, ao abrir, o que precisa ser feito agora.
- Não existe onde registrar o que aconteceu em um segundo contato, e a cadência é recusada em empresa recém-abordada.
- Painel, Metas e Relatórios mostram totais diferentes para o mesmo período.
- As telas têm muita informação com o mesmo peso, textos pequenos e botões cobertos.
- Quem trabalha em duas empresas precisa sair e entrar de novo para alternar.
- O sistema e as propostas não têm a identidade da empresa que os usa.

## Solution

Uma versão reformulada, entregue de uma vez, que mantém a base e todas as funções atuais:

- o Darwin entrega a quantidade configurada todos os dias, ou explica o motivo real quando não consegue;
- o sistema abre em **Hoje**, a fila do que fazer, e registra cada contato com um toque;
- os números usam uma única regra em todas as telas;
- o visual segue os princípios de design da Apple: limpo, preto como base, uma ação principal por tela, movimento que responde ao toque;
- cada empresa define suas cores e seu logo, que valem para o sistema e para as propostas;
- a busca ⌘K leva a telas, empresas, ações, contas e ao Darwin;
- a pessoa alterna entre suas contas pelo menu.

## User Stories

### Darwin e pesquisa diária

1. Como vendedor, quero receber todos os dias a quantidade de empresas configurada, para ter sempre quem abordar.
2. Como vendedor, quero que uma demora temporária da fonte não acabe com a pesquisa do dia, para não ficar sem lista.
3. Como vendedor, quero que o Darwin continue em outras cidades quando a do dia se esgotar, para completar a lista.
4. Como dono, quero que as cidades que escolhi sejam pesquisadas primeiro, para priorizar minha região.
5. Como vendedor, quero ver primeiro as empresas com mais dados, para começar pelas mais fáceis de abordar.
6. Como vendedor, quero receber também empresas que só têm telefone e endereço, no fim da lista, para não perder oportunidades.
7. Como dono, quero que a fonte paga só complete o que faltar, para controlar o gasto.
8. Como vendedor, quero que nichos sem categoria própria, como advocacia, também tragam empresas, para trabalhar qualquer mercado.
9. Como vendedor, quero que uma lista incompleta seja retomada ao longo do dia, para não depender de uma única tentativa.
10. Como vendedor, quero saber se a fonte falhou ou se as empresas acabaram, para decidir o que fazer.
11. Como vendedor, quero que uma pesquisa interrompida seja reiniciada sozinha, para não ver "pesquisando" para sempre.
12. Como dono, quero que o problema em uma empresa cliente não atrase a pesquisa das outras.
13. Como vendedor, quero descartar um resultado de qualquer fonte, para que ele não volte.
14. Como vendedor, quero que uma pesquisa pedida no chat rode mesmo com a rotina diária desligada, para que o pedido seja cumprido.
15. Como vendedor, quero ver sugestões de nicho e buscas recentes na pesquisa vazia, para começar rápido.
16. Como vendedor, quero ver as empresas em um mapa, para montar um roteiro por região.

### Hoje

17. Como vendedor, quero abrir o sistema na lista do que fazer, para começar a trabalhar na hora.
18. Como vendedor, quero ver a ação mais urgente primeiro, para não perder retornos.
19. Como vendedor, quero entender por que cada empresa está na lista, para saber o que dizer.
20. Como vendedor, quero chamar no WhatsApp ou ligar direto da lista, para ganhar tempo.
21. Como vendedor, quero concluir ou adiar uma ação com um toque, para manter a lista em dia.
22. Como vendedor, quero ver clientes ativos sem contato há 30 dias, para não perdê-los.
23. Como gestor, quero alternar entre minhas ações e as da equipe, para acompanhar todos.
24. Como vendedor, quero uma sugestão do que fazer quando a lista acabar, para continuar prospectando.
25. Como dono, quero que o Painel continue no menu com todos os números, para não perder nada do que uso.

### Registro de contato e cadência

26. Como vendedor, quero que o sistema pergunte "Como foi?" quando volto do WhatsApp ou da ligação, para não esquecer de registrar.
27. Como vendedor, quero responder "Respondeu", "Sem resposta" ou "Ligar depois", para registrar com um toque.
28. Como vendedor, quero que a próxima ação seja marcada sozinha, para não depender da memória.
29. Como vendedor, quero escolher o dia do próximo contato, para respeitar o que combinei.
30. Como vendedor, quero acrescentar uma anotação opcional, para lembrar da conversa.
31. Como vendedor, quero ignorar a pergunta quando não houve contato, para não registrar algo falso.
32. Como vendedor, quero desfazer um registro feito por engano, para não estragar o histórico.
33. Como vendedor, quero ativar a cadência em empresa recém-abordada, para acompanhar desde o início.
34. Como vendedor, quero que concluir tarefas em lote avance a cadência, para ter o mesmo efeito da conclusão individual.
35. Como gestor, quero que contatos seguintes não contem como novas abordagens, para que as metas sejam reais.

### Funil e ficha

36. Como vendedor, quero arrastar uma empresa entre etapas, para atualizar o funil rapidamente.
37. Como vendedor no celular ou no teclado, quero mover a empresa sem arrastar, para usar o funil em qualquer situação.
38. Como vendedor, quero ver próxima ação, valor, responsável e dias parado no cartão, para decidir sem abrir a ficha.
39. Como vendedor, quero desfazer uma mudança de etapa, para corrigir enganos.
40. Como vendedor, quero ver todas as etapas sem rolagem confusa, para entender o funil.
41. Como vendedor, quero que a ficha continue em uma janela no centro, mais organizada, para manter o que já conheço.
42. Como vendedor, quero ver no alto da ficha os botões de contato e a próxima ação, para agir logo.
43. Como vendedor, quero que a ação que apaga o histórico fique separada e peça confirmação, para não perder dados.
44. Como vendedor, quero informar o motivo ao descartar uma empresa, para aprender com as perdas.
45. Como gestor, quero ver os motivos de perda somados, para melhorar a oferta.
46. Como vendedor, quero mensagens prontas por nicho preenchidas com os dados da empresa, para abordar melhor.
47. Como gestor, quero criar e editar as mensagens prontas, para padronizar a equipe.
48. Como vendedor, quero que reuniões usem sempre o horário de Brasília, para não marcar errado em viagem.

### Propostas

49. Como vendedor, quero um botão "Fazer proposta" visível na ficha, para encontrar a função.
50. Como vendedor, quero mudar o preço só naquela proposta, para negociar sem alterar o catálogo.
51. Como vendedor, quero gerar o PDF mesmo usando emojis ou símbolos, para não receber erro.
52. Como vendedor, quero um link da proposta para mandar no WhatsApp, para o cliente abrir no celular.
53. Como cliente, quero ver serviços, preços e validade em uma página simples, para decidir.
54. Como cliente, quero chamar o vendedor no WhatsApp pela proposta, para tirar dúvidas.
55. Como cliente, quero baixar o PDF pelo link, para guardar.
56. Como dono, quero que PDF e link tenham nome, logo e cores da minha empresa, para passar profissionalismo.
57. Como vendedor, quero saber quando a proposta foi aberta, para ligar na hora certa.
58. Como vendedor, quero desligar um link, para retirar uma proposta enviada por engano.
59. Como cliente, quero uma mensagem clara quando o link venceu, para saber que devo pedir outro.

### Marca da empresa e aparência

60. Como dono, quero escolher cor principal, cor secundária e logo no cadastro, para o sistema ter a cara da empresa.
61. Como dono, quero ver uma prévia enquanto escolho, para decidir com segurança.
62. Como dono, quero mudar cores e logo depois, para acompanhar mudanças da marca.
63. Como dono, quero voltar ao padrão Arvello Approach, para desfazer a personalização.
64. Como usuário, quero ler tudo bem com qualquer cor escolhida, para não ser prejudicado pela marca.
65. Como usuário, quero que erro, atenção e sucesso tenham sempre as mesmas cores, para não confundir avisos.
66. Como usuário, quero o preto como padrão e um modo claro opcional, para usar também na rua.
67. Como usuário, quero textos legíveis e botões fáceis de tocar, para usar no celular.
68. Como usuário, quero uma ação principal por tela e o restante em menus, para não me perder.
69. Como usuário, quero que todas as funções atuais continuem existindo, para não perder meu jeito de trabalhar.
70. Como usuário, quero que nada cubra botões ou campos, para conseguir usar a tela inteira.
71. Como usuário que reduz movimento, quero transições discretas, para usar com conforto.
72. Como usuário, quero o Darwin 3D na tela dele e um ícone na busca nas demais, para o sistema abrir mais rápido.
73. Como usuário, quero um único nome para o produto e para cada área, para saber onde estou.

### Busca ⌘K

74. Como usuário, quero abrir a busca com ⌘K, Ctrl K ou um toque, para ir a qualquer lugar.
75. Como usuário, quero achar uma tela pelo nome, mesmo com erro de acento, para não procurar no menu.
76. Como vendedor, quero achar uma empresa por nome ou telefone, para abrir a ficha.
77. Como vendedor, quero criar tarefa ou proposta pela busca, para agir sem mudar de tela.
78. Como usuário, quero perguntar ao Darwin quando não houver resultado, para não ficar sem resposta.
79. Como usuário de teclado, quero navegar pelos resultados com as setas, para não usar o mouse.

### Contas

80. Como pessoa com duas empresas, quero que o aparelho lembre minhas contas, para não digitar a senha toda vez.
81. Como pessoa com duas empresas, quero alternar pelo menu em dois toques, para mudar rapidamente.
82. Como pessoa com duas empresas, quero ver nome, logo e cor da conta em uso, para não trabalhar na errada.
83. Como usuário, quero remover uma conta do aparelho, para deixar de usá-la ali.
84. Como usuário, quero que dados de uma conta nunca apareçam na outra, para manter as empresas separadas.
85. Como usuário, quero recuperar minha senha por e-mail, para voltar a entrar sozinho.

### Números

86. Como gestor, quero o mesmo total de abordagens em Painel, Metas e Relatórios, para confiar neles.
87. Como gestor, quero que a meta de propostas apareça no Painel, para acompanhá-la.
88. Como gestor, quero importar PDF com propostas enviadas, para completar os resultados.
89. Como gestor, quero encerrar o ciclo depois de importar, para começar o próximo.
90. Como gestor, quero que importações continuem no período certo ao mudar o dia do ciclo, para não perder dados.
91. Como usuário, quero digitar valores com ponto ou vírgula, para não registrar cem vezes mais.
92. Como gestor, quero ver conversões pequenas sem virarem zero, para medir melhorias.
93. Como gestor, quero metas em anéis com números inteiros legíveis, para entender de relance.
94. Como dono, quero que Financeiro e Clientes mostrem os mesmos valores, para fechar as contas.
95. Como dono, quero uma previsão de receita por etapa, para planejar o mês.
96. Como gestor, quero exportar empresas, vendas e relatórios para planilha, para analisar fora do sistema.
97. Como gestor, quero textos em português claro nos relatórios, para entender sem tradução.

### Avisos e erros

98. Como vendedor, quero receber no celular o aviso de retorno vencido, para não esquecer.
99. Como vendedor, quero um resumo pela manhã e o aviso de lista pronta do Darwin, para planejar o dia.
100. Como usuário, quero ligar ou desligar cada aviso, para não ser incomodado.
101. Como usuário, quero uma tela em português quando algo falha ou não existe, para saber como continuar.

## Implementation Decisions

### Entrega

- Tudo sai em uma única versão, em uma branch separada da principal. A branch principal não é alterada sem aprovação de quem publica.
- A entrega inclui um roteiro de publicação: ordem das atualizações do banco, variáveis novas e como voltar atrás.
- As mudanças no banco só acrescentam. Atualizações antigas não são editadas, e a versão atual continua funcionando depois de aplicá-las.

### Pesquisa diária

- Ordem das fontes: Foursquare; depois Google Maps, só para o que faltar. Overture mantém o papel atual.
- Cada cidade recebe até três tentativas. Falha da fonte é guardada como falha, nunca como "consultada".
- Ordem das cidades: a do dia, as outras escolhidas pela empresa e o rodízio nacional, até completar a lista. A rotina continua na hora seguinte se não terminar.
- Uma pesquisa pedida no chat para uma cidade específica permanece naquela cidade.
- O Google Maps é chamado no máximo uma vez por pesquisa, pedindo o dobro do que falta, até 20, com o teto atual de gasto.
- A seleção tem duas faixas: primeiro empresas bem documentadas; depois as que têm telefone e endereço.
- Um nicho pesquisado por palavras aceita a empresa cujo nome confirma o nicho, salvo categoria claramente incompatível.
- Execução sem progresso por 30 minutos é reiniciada, até três vezes. Uma retomada nunca repete a consulta paga.
- As empresas clientes são processadas de forma independente, com paralelismo limitado.

### Hoje, contato e cadência

- Hoje reúne retornos, tarefas, propostas sem resposta, conversas paradas e clientes sem contato em uma única fila ordenada por urgência. Cada item traz o motivo.
- Uma nova operação de registro de contato recebe canal, resultado, anotação e data opcionais. Ela grava atividade, última interação, etapa e próxima tarefa em conjunto.
- Resultados: "Respondeu" leva a Em conversa quando a etapa é anterior; "Sem resposta" agenda para dois dias úteis; "Ligar depois" usa a data escolhida ou o dia seguinte às 9h.
- Registrar de novo reagenda o retorno pendente em vez de criar outro.
- Desfazer vale por tempo curto, para o próprio autor e se a empresa não mudou desde então.
- "Como foi?" só aparece depois de abrir WhatsApp ou ligação pelo sistema e pode ser dispensado.
- Contatos seguintes usam um tipo de atividade que não conta como abordagem.
- A primeira abordagem passa a valer como última interação e habilita a cadência.

### Funil, ficha e perdas

- Arrastar segue o ponteiro, pode ser interrompido e respeita a trava de versão existente. Em conflito, o cartão volta e o motivo aparece.
- Existe sempre uma alternativa ao arrasto, acessível por toque e teclado.
- A ficha permanece como janela central.
- O motivo da perda é um campo próprio, com opções fixas: preço, momento, sem resposta, sem perfil e outro.
- As mensagens prontas pertencem à empresa, por nicho, e aceitam nome, nicho e cidade. O sistema não envia mensagens sozinho.

### Propostas

- A versão da proposta guarda o preço usado, além do preço do catálogo, e um retrato da marca no momento da criação.
- O link público usa um código longo e aleatório, mostra só aquela versão e não expõe outros dados. Vence na validade da proposta ou em 30 dias e pode ser desligado.
- A página pública não é indexada por buscadores e registra a abertura, sem dados pessoais do visitante.
- O link não tem aceite: oferece WhatsApp e PDF.
- O PDF substitui ou remove caracteres que a fonte não suporta.

### Marca e aparência

- A empresa ganha cor principal, cor secundária e logo, definidos no cadastro e editáveis por dono e gestor. Empresas existentes começam no padrão.
- Todas as cores da interface vêm de um único conjunto de variáveis. Cores escritas direto nas telas são migradas em etapas, por área.
- O sistema calcula variações legíveis da cor da empresa para fundo preto e claro, inclusive a cor do texto sobre botões. Contraste mínimo de 4,5 para textos.
- Cores de erro, atenção e sucesso são fixas.
- Escala visual: quatro tons de texto, três de superfície, três raios de borda e texto mínimo de 13 px. Alvos de toque com pelo menos 44 px.
- Preto é o padrão. O modo claro é uma escolha de cada pessoa.
- O nome é "Arvello Approach" em todos os lugares, e cada área tem um só nome.
- O Darwin 3D é carregado apenas na tela dele.

### Contas

- O aparelho guarda sessões separadas, em cookies protegidos e inacessíveis ao código da página, por 30 dias. A senha nunca é guardada.
- A cada troca, o servidor valida a conta escolhida. Sair apaga aquela conta do aparelho.
- Ao trocar, a tela recarrega por completo para não misturar dados.
- Cada login continua pertencendo a uma única empresa.

### Números

- Uma única definição de abordagem, usada por Painel, Metas e Relatórios: a primeira entrada em Abordado conta uma vez.
- Datas de corte sempre em horário de Brasília.
- A previsão soma o valor das propostas abertas multiplicado pela taxa histórica da etapa. Com pouco histórico, a tela avisa e mostra só o total em aberto.
- A exportação gera CSV compatível com Excel em português e respeita filtros e permissões.

### Serviços externos

- Recuperação de senha, avisos no celular e mapa dependem de chaves configuradas na publicação. Sem elas, a função fica oculta e o resto funciona normalmente.

## Testing Decisions

- Um bom teste verifica o que a pessoa vê e consegue fazer, sem depender de como o código foi escrito.
- **Ponto principal de teste:** o sistema aberto em um navegador, com banco isolado e dados fictícios, no computador e no celular. Já existe uma coleção de testes desse tipo, com fluxos de CRM, metas, pesquisa e responsividade, que serve de modelo.
- **Segundo ponto:** a execução completa da pesquisa diária com fontes simuladas, porque fonte lenta, fora do ar e cidade esgotada não podem ser provocadas pelo navegador. Já há um teste desse processo como modelo.
- Cenários da pesquisa: fonte lenta, fonte fora do ar, cidade esgotada, várias cidades, nicho sem categoria, complemento pelo Google e retomada sem cobrança dupla.
- Cenários pelo navegador: fila de Hoje, registro e desfazer, arrastar com mouse e por toque, busca, troca entre duas contas, proposta por link em janela sem login, marca aplicada, modo claro e exportação.
- A troca de contas verifica que nenhum dado da empresa anterior aparece depois da troca.
- As atualizações do banco são aplicadas em um banco vazio e em uma cópia do estado anterior, com o mesmo perfil restrito usado no ar.
- Cada tela alterada recebe capturas no computador e no celular, com verificação de contraste, tamanho de toque e sobreposição.
- Os 836 testes que passam hoje continuam passando. Os 19 que já falhavam são avaliados: corrigidos se estiverem desatualizados ou tratados como defeito.

## Out of Scope

- Aceite ou assinatura da proposta pelo link.
- Envio automático de mensagens pelo sistema.
- Um único login para várias empresas.
- Ficha em painel lateral.
- Aplicativo nas lojas da Apple ou do Google.
- Publicação e atualização do banco real, feitas por quem tem acesso.
- Remoção de qualquer função existente.

## Further Notes

- A causa exata da lista curta no sistema no ar não foi confirmada, por falta de acesso aos registros. Os cenários foram reproduzidos com fontes simuladas. Na publicação, é preciso conferir se a chave do Foursquare continua válida.
- Há itens adicionais tratados fora desta issue.
- O modo claro e a marca por empresa afetam todas as telas e devem começar pela base de cores, antes da reformulação de cada área.

