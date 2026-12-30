# Levantamento do Arvello Approach

29/12/2026. Base para as skills de perguntas, spec e tickets. Retrato do sistema antes da reformulação.


Provas usadas:
- **[testado]** provoquei o erro em cópia local, com dados fictícios;
- **[simulado]** teste automático com as fontes de busca simuladas;
- **[lido]** segui o caminho no código, sem provocar o erro.

## 1. O que foi pedido

1. Visual realmente estilo Apple, mais limpo e simples, **sem perder a base atual nem tirar funções**.
2. Consertar todos os erros encontrados.
3. Implementar as ideias sugeridas, desde que não atrapalhem o que já funciona.
4. Comandos mais fáceis: ⌘K para procurar uma aba (aprovado: "gostei dessa ideia").
5. Completar o que falta no fluxo.
6. Mostrar ideias e prints durante o trabalho, contando o que está sendo feito.
7. **Trocar de conta rapidamente**: o Senhor Fecchio tem duas contas (pessoal e de outra empresa).
8. **Darwin voltar a trazer empresas todos os dias**, na quantidade configurada (10 ou 15). Ontem trouxe 1.
9. Antes de construir: perguntas → spec → tickets.

## 2. Situação do projeto

- Branch `feat/reformulacao-apple`, criada a partir da `main` (`8b44a7d`), só neste computador. Nenhum commit novo.
- Única mudança: o arquivo de teste `tests/unit/prospecting-daily-fill.test.ts`, que reproduz o problema do Darwin.
- O conserto do Darwin foi desenhado, mas **não aplicado**. Os dois ajudantes foram parados sem alterar arquivos.
- Sem acesso ao banco real, à Vercel (Senhor Fecchio também não tem) nem às contas de busca.
- 859 testes: 836 passam, 19 já falhavam antes, 4 pulados. O sistema compila.

## 3. Como o sistema funciona

Encontrar (Pesquisa e Darwin) → Abordar (entra no funil) → Conversar → Retomar (cadência) → Vender (proposta e venda) → Medir (Painel, Metas, Relatórios, Financeiro).

- Cada empresa cliente tem seus dados separados. Papéis: dono, gestor e vendedor.
- Fontes: Foursquare (gratuita, a que "começa com F"), Google Maps via Apify (paga) e Overture (só entra quando a paga está desligada).
- A rotina diária roda de hora em hora a partir do horário configurado (padrão 9h).

## 4. Darwin: por que traz poucas empresas

Em 7 cenários de teste, 6 falham hoje; em um deles a lista termina com exatamente 1 empresa em vez de 10 **[simulado]**.

| Causa | O que acontece |
|---|---|
| Uma falha encerra o dia | Se o Foursquare demora mais de 30 s uma vez, é marcado como "já consultado" e não é tentado de novo. |
| A cidade se esgota | Empresas já sugeridas não voltam. Quando a cidade seca, o Darwin não passa para outra. |
| Pede o número exato ao Google | Pede no máximo 10 e descarta conhecidas, redes grandes e as sem site. Sobra pouco. Com limite de 15, nem poderia chegar a 15. |
| Nicho sem categoria própria | "Silva Advocacia", classificada como "Law Office", recebe nota 66 e é descartada (mínimo 80). |
| Lista curta não é retomada | Com o Google ligado, uma lista incompleta é dada como terminada. |
| Execução que cai no meio | Fica em "pesquisando" para sempre **[lido]**. |
| Aviso enganoso | Falha da fonte aparece como "não encontrou empresas". |

**Não sei** qual delas ocorreu ontem: precisaria do registro do sistema no ar. Outra hipótese aberta é a chave do Foursquare vencida; nesse caso, só o código não resolve.

Conserto desenhado: até 3 tentativas por cidade; continuar nas outras cidades escolhidas (ou na rotação, se nenhuma foi escolhida); pedir ao Google o dobro do que falta, até 20; aceitar telefone + endereço para completar a lista; retomar de hora em hora; reiniciar execução parada há 30 min; aviso com o motivo real.

Outros pontos **[lido]**: "Descartar" só aceita uma das três fontes **[testado]**; exigir Instagram com a busca do Google dá sempre zero; pesquisa agendada no chat não roda se a rotina estiver desligada; todas as empresas clientes são processadas em fila, em até 60 s.

## 6. Erros nos números

1. Uma abordagem conta duas vezes no Painel (3→5; Relatórios 3→4) **[testado]**.
2. Importar PDF com "Propostas enviadas" falha **[testado]**.
3. Encerrar o ciclo falha depois de uma importação **[testado]**.
4. Meta de propostas aparece como "sem meta" **[testado]**.
5. "1500.50" vira R$ 150.050 **[testado]**.
6. Metas contam retorno como nova abordagem; progresso personalizado soma o importado duas vezes; Painel perde dados em ciclo com mais de 32 dias; conversão de 0,4% vira 0%; mudar o dia do ciclo esconde importações; PDF importado após encerrar não soma no ciclo novo; cliente cadastrado com data diverge no Financeiro **[lido]**.

Itens 2 e 3 exigem atualização do banco real.

## 7. Erros no fluxo

1. Nenhuma tela registra um segundo contato; abrir WhatsApp ou ligar não grava nada **[lido]**.
2. Cadência recusada em empresa nova **[testado]**. Funciona se a mesma empresa for abordada de novo pela pesquisa.
3. Concluir tarefas em lote trava a cadência; ela também pode se pausar antes da primeira tarefa **[lido]**.
4. Emoji na observação impede gerar o PDF da proposta **[testado]**.
5. Reunião usa o fuso do aparelho **[lido]**.
6. "Devolver para pesquisa" apaga todo o histórico e parece igual a "Descartar" **[lido]**.
7. Página inexistente em inglês e fundo branco; não há telas próprias de erro **[testado]**.
8. Sem desfazer, busca geral, avisos, exportação nem recuperação de senha.
9. Envio de mensagens pelo sistema está sempre bloqueado: não há serviço conectado **[lido]**.

## 8. Visual

**Manter:** verde e fundo escuro, logo, barra flutuante do celular, Darwin, respeito a quem reduz movimento.

**Mudar:**
- tudo tem o mesmo peso: cartões com borda em toda parte e dois botões verdes disputando atenção;
- "o que fazer agora" é o 5º bloco do Painel; ele tem 2.738 px no computador e 4.731 no celular;
- 91 textos de 10 ou 11 px; 86 dos 282 textos medidos no Painel com contraste baixo;
- valores sobrepostos nos gráficos de metas do Painel; nomes e valores cortados;
- Darwin cobre botões em Metas, na tela dele e no celular;
- funil: todo cartão diz "Há atividade", não dá para arrastar, a 6ª coluna fica cortada;
- no celular há três campos antes da primeira empresa;
- termos internos na tela: "WHATSAPP", "OTHER", "WON", "anotaçãoões";
- três nomes do produto: Arvello, Arvelo e Atelier; áreas com dois nomes (Empresas/Pesquisar, Funil/CRM);
- metas em três telas e "Fechar o dia" em duas.

**Direção proposta:** uma ação principal por tela; texto mínimo de 13 px; 4 tons de texto e 3 de fundo; espaço no lugar de borda; ficha como painel lateral (no celular, sobe de baixo); movimento que acompanha o dedo; vidro só no que flutua; Darwin dentro da busca.

## 9. Troca de conta

Hoje cada login pertence a uma única empresa e o e-mail é único. Ou seja, as duas contas do Senhor Fecchio têm e-mails diferentes, e trocar exige sair e entrar de novo.

- **Opção A, contas lembradas no aparelho:** entra uma vez em cada conta e alterna pelo menu, como no Instagram. Não muda o banco. **Recomendo começar por ela.**
- **Opção B, um login com várias empresas:** mais elegante, mas muda banco, convites e permissões. Risco maior.

## 10. Ideias novas

| Ideia | Situação |
|---|---|
| ⌘K para abas, empresas e ações | aprovada |
| Tela Hoje com registro em um toque e Desfazer | proposta |
| Funil de arrastar, com próxima ação, valor, dono e dias parado | proposta |
| Anéis de metas | proposta |
| Modelos de mensagem por nicho | proposta |
| Motivo da perda | proposta |
| Previsão de receita por etapa | proposta |
| Alerta de cliente parado | proposta |
| Exportar para planilha | proposta |
| Modo claro | proposta |
| Mapa na pesquisa | depende de serviço de mapas |
| Avisos no celular | depende de serviço de envio |
| Recuperar senha | depende de serviço de e-mail |
| Proposta com link e aceite | página pública nova; exige cuidado de segurança |

## 11. Decisões tomadas (29/12/2026)

1. **Entrega:** tudo de uma vez. O código vai para o GitHub em branch separada; o João publica de casa e atualiza o banco, com passo a passo.
2. **Darwin, cidade:** acabou a cidade do dia, pode seguir para qualquer cidade do Brasil, mesmo quando há cidade escolhida.
3. **Darwin, qualidade:** empresa só com telefone e endereço entra no fim da lista.
4. **Google Maps:** só completa o que faltar, uma vez por busca, teto de US$ 0,60.
5. **Troca de conta:** o aparelho lembra as contas e alterna pelo menu, sem mudar o banco.
6. **Tela inicial:** Hoje. O Painel continua no menu.
7. **Limpeza:** o que é pouco usado vai para menu ou ⌘K. Nenhuma função é removida.
8. **Cores:** cada empresa define as próprias cores (principal e secundária) e o logo ao se cadastrar, e pode mudar depois nos ajustes. O sistema inteiro usa essas cores. Sem escolha, vale o padrão Arvello Approach (preto com verde). A base é sempre preta; **o modo claro também entra**, como opção de cada pessoa.
9. **Darwin 3D:** grande só na tela dele; nas outras, ícone na busca.
10. **⌘K:** abas, empresas, ações, troca de conta e pergunta ao Darwin.
11. **Contato:** "Como foi?" ao voltar do WhatsApp ou da ligação, com Desfazer.
12. **Funil:** arrastar; cartão com próxima ação, valor, responsável e dias parado.
13. **Ficha:** continua janela no centro (não painel lateral).
14. **Vendedor:** descarta e recupera; excluir de vez, importar e apagar resultados ficam com dono e gestor.
15. **Ideias incluídas:** mensagens prontas por nicho, motivo da perda, previsão de receita, alerta de cliente parado, exportar para planilha, recuperar senha, avisos no celular, mapa na pesquisa.
16. **Proposta:** botão "Fazer proposta" visível; PDF e link; no link o cliente vê e chama no WhatsApp (sem aceite); PDF e link com nome, logo e cores da empresa que envia; preço pode mudar só naquela proposta.
17. **Nome:** Arvello Approach.
18. **Spec e tickets:** no GitHub, sem os itens de segurança; estes ficam só neste computador.

Suposições minhas, sujeitas a confirmação:
- contas lembradas valem 30 dias; sair apaga a conta daquele aparelho;
- link da proposta: endereço impossível de adivinhar, vence com a validade ou em 30 dias, pode ser desligado;
- avisos: retorno vencido, resumo da manhã e lista do Darwin pronta; cada pessoa liga ou desliga;
- cor escolhida difícil de ler no preto ou no branco é clareada ou escurecida só onde precisa; o texto do botão muda sozinho entre preto e branco;
- vermelho de erro, amarelo de atenção e verde de sucesso não mudam com a marca;
- só dono e gestor mudam cores e logo; as empresas já cadastradas começam no padrão;
- cores e logo exigem campos novos no banco (o João aplica na publicação);
- e-mail, avisos e mapa dependem de chaves que o João configura; sem elas, o resto funciona e essas funções ficam ocultas.

## 12. Ordem sugerida

Darwin → números → registro de contato e cadência → troca de conta → base visual e ⌘K → Hoje, Funil e ficha → Metas, Relatórios e demais telas → ideias novas.
