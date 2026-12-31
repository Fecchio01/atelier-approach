# Publicação da versão nova

Siga na ordem. Cada passo diz o que você deve ver. Se o que aparecer for diferente, pare ali e peça ajuda: nada depois faz sentido antes disso.

Três avisos:

- O banco é atualizado **antes** do código. As atualizações só acrescentam, e o sistema antigo continua funcionando com o banco novo (foi ensaiado).
- Faça num horário sem uso, do passo 5 ao 9 sem pausa.
- Nunca cole senhas, chaves ou a conexão do banco em conversa, e-mail ou arquivo do projeto.

## O que você precisa ter à mão

- Acesso à Vercel (o projeto do sistema) e à Supabase (o banco).
- Um Mac com o projeto, o Node e o Homebrew.
- Celular (de preferência um iPhone e um Android) e computador.

## Antes de publicar

### 1. Preparar o computador

Na pasta do projeto, já na versão que vai ser publicada:

```bash
brew install postgresql@17
export PATH="$(brew --prefix postgresql@17)/bin:$PATH"
npm ci
pg_dump --version
```

Esperado: `npm ci` termina sem erro e a última linha mostra `pg_dump (PostgreSQL) 17`.

### 2. Guardar a conexão do banco só nesta janela do Terminal

Na Supabase: botão **Connect** > **Session pooler** (porta 5432). Copie o endereço e troque o trecho da senha pela senha do banco.

```bash
read -rs BANCO
```

Cole o endereço e aperte Enter (nada aparece na tela). Depois:

```bash
export DATABASE_URL="$BANCO?schema=atelier"
echo "${BANCO##*@}"
```

Esperado: o endereço do servidor, terminando em `:5432/postgres`, sem a senha.

Se fechar o Terminal, repita os passos 1 (a linha do `export PATH`) e 2.

### 3. Fazer a cópia do banco

```bash
ARQUIVO="$HOME/arvello-copia-$(date +%Y%m%d-%H%M).dump"
pg_dump "$BANCO" --schema=atelier --format=custom --file="$ARQUIVO"
pg_restore --list "$ARQUIVO" | grep -c "TABLE DATA"
ls -lh "$ARQUIVO"
```

Esperado: nenhum erro, um número perto de **38** e um arquivo com tamanho maior que zero. Guarde o arquivo fora da pasta do projeto: ele tem dados reais.

### 4. Conferir o que falta aplicar no banco

```bash
npx prisma migrate status
```

Esperado: exatamente estas 14 como pendentes, e nenhuma outra:

```
20261229060000_metric_import_proposals_and_cycle_dates
20261229060100_baseline_tables_app_access
20261229070000_research_dismissal_company
20261229080000_attempt_limits_and_paid_usage
20261229090000_company_brand
20261229100000_contact_registration
20261229130000_undo_stage_move_access
20261229140000_discard_reason
20261229160000_proposal_snapshot
20261229170000_proposal_link
20261229180000_message_templates
20261229210000_password_reset
20261229220000_push_notifications
20261229230000_loss_records
```

Se aparecerem outras (mais antigas) como pendentes, **pare**: o registro do banco está diferente do projeto, e aplicar tudo pode falhar no meio.

### 5. Variáveis na Vercel

Em **Settings > Environment Variables**, ambiente **Production**. Elas só valem a partir da próxima publicação, então pode cadastrar agora.

**Já devem existir. Não troque o valor:**

| Nome | Para que serve | Sem ela |
|---|---|---|
| `DATABASE_URL` | conexão do sistema com o banco | nada funciona |
| `AUTH_SECRET` | protege o login e os links de proposta | ninguém entra; trocar o valor desconecta todos e quebra os links já enviados |
| `CRON_SECRET` | autoriza as tarefas automáticas | a pesquisa diária, a cadência, a limpeza e os avisos não rodam |

As variáveis `AUTH_INTERNAL_*`, se existirem, também ficam como estão.

**Novas, todas opcionais:**

| Nome | Para que serve | Onde obter | Sem ela |
|---|---|---|---|
| `APP_URL` | endereço do sistema, com `https://` e sem nada depois | o seu domínio | "Esqueci a senha" não aparece |
| `RESEND_API_KEY` | envio do e-mail de senha | resend.com, com o domínio verificado e o rastreamento de cliques e aberturas **desligado** | idem |
| `EMAIL_FROM` | remetente, ex.: `Arvello Approach <nao-responda@seu-dominio>` | o domínio verificado no Resend | idem |
| `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` | avisos no celular | rode **uma única vez** `npx web-push generate-vapid-keys` e guarde o par | a opção de avisos não aparece |
| `VAPID_SUBJECT` | contato exigido pelo serviço de avisos | `mailto:` seguido do seu e-mail, ou o endereço do sistema | idem |
| `GEOAPIFY_API_KEY` | mapa na Pesquisa | myprojects.geoapify.com (plano gratuito); em **Allowed HTTP referrers** coloque o seu domínio | o mapa não aparece |
| `PAID_SEARCH_DAILY_LIMIT` | máximo de buscas pagas por empresa por dia | você escolhe | vale 20; `0` bloqueia a busca paga manual |
| `PAID_SEARCH_TOTAL_DAILY_LIMIT` | máximo de buscas pagas por dia no sistema todo | você escolhe | vale 100 |

**Fontes de pesquisa e inteligência artificial (podem já existir):**

| Nome | Para que serve | Sem ela |
|---|---|---|
| `FSQ_PLACES_TOKEN` | base aberta do Foursquare, sem custo por busca (portal do Foursquare, Open Source Places) | a busca usa as outras fontes |
| `APIFY_API_TOKEN` e `APIFY_PROSPECTING_ENABLED=true` | busca paga no Google Maps (apify.com) | sem busca paga |
| `GOOGLE_GENERATIVE_AI_API_KEY`, `GEMINI_ASSISTANT_ENABLED=true` e `GEMINI_PROJECT_TIER=free` (as três juntas) | inteligência artificial: mensagens sugeridas, Darwin por texto livre, nichos fora da lista (aistudio.google.com) | o sistema funciona, sem as sugestões |

## Publicar

### 6. Atualizar o banco (13 das 14)

A `20261229070000` fica para a hora de publicar o código.

```bash
mv prisma/migrations/20261229070000_research_dismissal_company ../segurar-070000
npx prisma migrate deploy
```

Esperado: a lista com as 13 e no fim `All migrations have been successfully applied.` Se der erro, não repita às cegas: copie a mensagem (sem a conexão) e peça ajuda.

### 7. Conferir que o sistema atual continua de pé

Abra o sistema no ar (ainda é o antigo), entre, abra o funil e mova uma empresa de etapa.

Esperado: tudo como antes.

### 8. Aplicar a última

```bash
mv ../segurar-070000 prisma/migrations/20261229070000_research_dismissal_company
npx prisma migrate deploy
git status --short prisma
```

Esperado: aplica só a `20261229070000`, e o `git status` não mostra nada.

### 9. Publicar o código, imediatamente

Publique como de costume (juntar o ramo em `main`). Não altere o Build Command da Vercel: a instalação já aplica sozinha uma correção de que o sistema precisa.

Esperado: a publicação aparece como **Ready** na Vercel.

### 10. Acertar o que foi descartado entre o passo 8 e o 9

Na Supabase, **SQL Editor**, cole e rode:

```sql
UPDATE "atelier"."ResearchDismissal" AS dismissal
SET "organizationId" = member."organizationId"
FROM "atelier"."MemberProfile" AS member
WHERE member."id" = dismissal."ownerId" AND member."organizationId" <> dismissal."organizationId";
```

Esperado: `Success`. Zero ou poucas linhas alteradas.

Depois, **recarregue as abas que já estavam abertas** e peça o mesmo à equipe. Uma aba antiga recusa salvar e diz "Você trocou de conta" até ser recarregada.

## Conferir no ar

### 11. No computador

| Faça | Esperado |
|---|---|
| Entrar com a sua conta | abre em **Hoje** |
| Funil: arrastar uma empresa e usar **Desfazer** | ela volta |
| Tocar em WhatsApp numa ficha, voltar e responder "Como foi?" | o contato aparece no histórico |
| Pesquisa: em **Mais filtros**, buscar pelo nome uma empresa que você conhece, escolhendo estado e cidade | resultados aparecem; em Vercel > **Logs** não há `Foursquare lookup failed` (se houver, o `FSQ_PLACES_TOKEN` venceu: gere outro) |
| Pesquisa: ver no mapa (se cadastrou a chave) | as ruas aparecem |
| Configurações > Comercial > Empresa: preencher **WhatsApp para clientes** | salva |
| Numa empresa de teste: fazer uma proposta, baixar o PDF (com logo, se houver) e criar o link | o PDF abre; o link abre numa janela anônima; a prévia aparece no WhatsApp |
| Exportar uma planilha e abrir no Excel | acentos e valores corretos |
| "Esqueci a senha" com a sua própria conta | o e-mail chega, a senha troca, o outro aparelho é desconectado |

### 12. No celular (iPhone e Android)

| Faça | Esperado |
|---|---|
| Abrir o site e adicionar à tela de início | abre como aplicativo, já conectado ou pedindo login |
| Arrastar um cartão com o dedo; depois só rolar passando o dedo | arrasta quando segura; passar o dedo rola sem mover |
| Tocar em WhatsApp numa empresa e voltar | pergunta "Como foi?" |
| Usar o botão voltar do Safari depois de trocar de conta | nada da conta anterior aparece |
| Exportar uma planilha no iPhone | abre o compartilhar |
| Configurações: ligar os avisos, com duas contas, e depois **Sair** de uma | os avisos chegam só da conta ligada; após sair, param |

## O que muda para quem usa

- Um PDF de resultados com período "dia 1 até hoje" passa a somar no ciclo atual. O de um período já fechado não soma em ciclo nenhum.
- O total de empresas já abordadas no passado pode diminuir: agora cada empresa conta uma vez.
- Remover alguém da equipe troca o link de convite.
- Uma proposta nova, ou o descarte da empresa, não desliga o link antigo: desligue na ficha.

## Como voltar atrás

| Passo | Como desfazer |
|---|---|
| 5, variáveis | apague as novas e publique de novo |
| 6 e 8, banco | **não desfaça**: o sistema antigo funciona com o banco atualizado |
| 9, código | Vercel > **Deployments** > publicação anterior > **Promote to Production** (ou Instant Rollback). Recarregue as abas abertas |
| 10 | nada a desfazer |

Depois de voltar o código e publicar de novo, rode outra vez o SQL do passo 10.

Só se dados tiverem se perdido: a cópia do passo 3 é restaurada num banco **vazio** (um projeto novo na Supabase), nunca por cima do que está no ar:

```bash
pg_restore --no-owner --dbname="ENDERECO_DO_BANCO_VAZIO" "$ARQUIVO"
```

Antes, rode nesse banco vazio, pelo SQL Editor: `CREATE ROLE atelier_app;` (se disser que já existe, siga).
