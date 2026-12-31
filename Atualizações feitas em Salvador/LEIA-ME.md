# Atualizações feitas em Salvador

Tudo o que foi feito no Arvello Approach entre 29 e 30/12/2026. Comece por aqui.

## Situação

- O código novo está neste ramo, `feat/reformulacao-apple`. **O sistema no ar ainda é o antigo.**
- As 31 tarefas e os consertos da revisão final estão prontos.
- **Não junte na `main` antes de atualizar o banco.** Siga [docs/publicacao.md](../docs/publicacao.md), na ordem: ele diz o que fazer e o que deve aparecer em cada passo.

## O que mudou

- **Visual novo:** estilo Apple, preto por padrão, modo claro opcional e cores e logo de cada empresa.
- **Hoje:** o sistema abre na fila do que fazer.
- **Darwin:** insiste quando a fonte falha, procura em outras cidades e explica quando falta empresa.
- **Funil:** arrastar entre etapas, com Desfazer.
- **Contato:** "Como foi?" ao voltar do WhatsApp ou da ligação.
- **Proposta:** PDF e link com a marca da empresa.
- **Busca:** ⌘K (Ctrl K no Windows) para telas, empresas e ações.
- **Contas:** trocar de empresa em dois toques.
- **Também:** mensagens prontas, motivo da perda, previsão de receita, planilha, mapa, recuperar senha e avisos no celular.
- **Números:** Painel, Metas, Relatórios e Financeiro agora batem.

## O que falta

**Corrigido depois da pesquisa real de barbearias no Rio de Janeiro:**
1. A busca por cidade usa o contorno real da cidade e deixa as vizinhas de fora. Quando o mapa não tem o contorno (Brasília, por exemplo), continua valendo a área em volta.
2. A mesma empresa aparece uma vez só, mesmo com o endereço escrito de dois jeitos.
3. O endereço mostra "RJ". Empresas salvas antes continuam com o texto antigo.
4. A busca de 60 empresas caiu de cerca de 35 para 13 a 15 segundos, medida num computador; falta medir na Vercel.
5. Pesquisar o estado do Rio de Janeiro ou de São Paulo sem escolher cidade cobre o estado inteiro, não só a capital. A lista começa pela capital e chega ao interior em "carregar mais". Empresas com a sigla de outro estado no endereço ficam de fora.

**Outros limites conhecidos:**
- Concluir tarefa ou retorno não tem Desfazer.
- Uma proposta nova não desliga o link da antiga: desligue na ficha.

**Ainda não testado de verdade:** iPhone e Android, Safari, Vercel, Foursquare, Google (Apify), inteligência artificial, e-mail, mapa e avisos. Esses testes usaram respostas simuladas. A pesquisa real usou só a base gratuita Overture.

**Decisões do dono:**
- Adiar o retorno de um colega: hoje o retorno passa para quem adiou. Manter com o colega?
- O vendedor não reabre um dia fechado. Manter assim?
- Duas telas antigas, que já não apareciam no sistema, continuam guardadas no código. Apagar?
- A rotina do Darwin completa com o Google no máximo 5 nichos por dia. Manter?

## Abrir em outro computador

```bash
git clone https://github.com/Fecchio01/atelier-approach.git
cd atelier-approach
git switch feat/reformulacao-apple
npm ci
```

As chaves e a conexão do banco não estão aqui, porque o repositório é público. Elas ficam na Vercel; os nomes estão em `.env.example`.

Para continuar com o Claude, abra essa pasta nele e escreva: "Leia a pasta Atualizações feitas em Salvador e continue de onde paramos."

## O que tem nesta pasta

| Arquivo | Conteúdo |
|---|---|
| [1-plano.md](1-plano.md) | o plano completo |
| [2-levantamento-e-decisoes.md](2-levantamento-e-decisoes.md) | os problemas do sistema antigo e as decisões tomadas |
| [3-tarefas.md](3-tarefas.md) | as 28 tarefas, com link |
| [4-conferencia-item-por-item.md](4-conferencia-item-por-item.md) | cada pedido e a prova |
| [5-nossa-conversa.md](5-nossa-conversa.md) | a conversa: pedidos, respostas e explicações |
| [6-consertos-da-revisao.md](6-consertos-da-revisao.md) | o que a revisão final achou |
| [7-inventario-antigo-e-novo.md](7-inventario-antigo-e-novo.md) | 619 itens do sistema antigo comparados com o novo |
| [prints](prints) | todas as telas no preto: `cel` é celular, `pc` é computador |

Os arquivos citam `.scratch/`: é uma pasta de rascunho que ficou no computador do Joaquim. Os detalhes de segurança ficaram fora deste repositório público; peça ao Joaquim.
