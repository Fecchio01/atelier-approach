# Base visual do Arvello Approach

Preto como base, claro por escolha da pessoa, uma ação principal por tela e espaço no lugar de borda.
Os valores ficam em `app/globals.css`. A tela de referência é `app/(app)/equipe`.

## Cores

Use sempre o nome, nunca o valor (`bg-surface-1`, não `bg-[#161618]` nem `text-white/55`).
Funcionam com `bg-`, `text-`, `border-`, `divide-` e com opacidade (`bg-danger/10`).

| Nome | Para quê |
|---|---|
| `canvas` | fundo da página |
| `surface-1` | cartão, grupo, menu lateral |
| `surface-2` | campo, trilho do seletor, hover |
| `surface-3` | botão secundário, item ativo |
| `ink` | texto principal |
| `ink-2` | texto de apoio forte |
| `ink-3` | descrição, legenda |
| `ink-4` | o menos importante (ainda passa em contraste 4,5) |
| `line` | separador fino |
| `brand` / `on-brand` | preenchimento da marca e o texto sobre ele |
| `brand-ink` | a marca usada como texto ou ícone (legível no preto e no claro) |
| `brand-soft` | fundo suave da marca |
| `brand-hover` | botão principal no hover |
| `accent` | cor secundária da empresa (ver abaixo) |
| `danger` / `on-danger` | erro e ação destrutiva |
| `warning`, `success`, `info` | atenção, sucesso, informação (não mudam com a marca) |

`brand` nunca é cor de texto no claro: use `brand-ink`.

### Cores por empresa

Cada empresa escolhe cor principal, cor secundária (opcional) e logo, no primeiro cadastro ou em
Configurações > Comercial (dono e gestor). Sem escolha, vale o padrão: preto com o verde Arvello Approach.

`lib/brand-colors.ts` calcula as variantes legíveis (texto com 4,5 nos dois fundos e nos tons suaves;
texto do botão preto ou branco; botão nunca some no fundo) e o servidor as escreve no `style` do `<html>`.
Só as entradas mudam; os nomes usados nas telas são os mesmos.

```css
--brand-primary, --brand-primary-light          /* preenchimento no preto e no claro */
--brand-on-primary, --brand-on-primary-light    /* texto sobre ele */
--brand-hover-mix, --brand-hover-mix-light      /* para onde o botão vai no hover */
--brand-text-dark, --brand-text-light           /* a marca como texto */
--brand-accent-dark, --brand-accent-light       /* secundária (padrão: transparente) */
```

**Secundária, com parcimônia.** Só dois lugares no sistema: a marca fina do item atual no menu (lateral,
barra e gaveta do celular) e o sobretítulo do `PageHeading`. Nunca em botão, texto corrido ou fundo.
Sem secundária, não há marca e o sobretítulo fica cinza.

**Telas ainda pretas.** `--atelier-green` vale a variante legível no preto, porque ali o mesmo nome é
texto e preenchimento. Uma cor escura aparece um pouco mais clara nelas.

**Logo.** PNG, JPEG ou WebP conferido pelo conteúdo, até 300 KB, guardada no banco como a foto de perfil
(SVG não). Logo de um tom só, em fundo transparente, ganha uma plaquinha onde sumiria.

**Fora das telas** (PDF, link da proposta): `getCompanyBrand()` de `lib/company-brand.ts`. Sem sessão,
chame dentro de `runAsOrganization`.

## Tema

`Automático`, `Preto` ou `Claro`, em Configurações, guardado no cookie `arvello_theme` (padrão `dark`).
O servidor escreve `data-theme` no `<html>`, por isso a tela não pisca. Código em `lib/theme.ts`.
Mudou uma cor do claro? Mude nos dois blocos (`theme:light` e `theme:auto-light`); um teste cobra.

## Texto, espaço, forma

- Tamanhos: `text-caption` (13, o mínimo), `text-body` (15), `text-headline` (17), `text-title` (22), `text-largetitle` (34). Não use `text-xs`, `text-[10px]` nem `text-[11px]`.
- Peso `font-semibold` para destaque; `font-bold` só no título da página.
- Espaços: a escala do Tailwind, mais `p-page` (margem da tela), `space-y-section` (entre grupos) e `min-h-tap` (44 px, alvo de toque).
- Raios, só três: `rounded-control`, `rounded-card`, `rounded-sheet` (e `rounded-full` para círculos).
- Sombras: `shadow-raised` (cartão no claro) e `shadow-float` (o que flutua).
- Translúcido só no que flutua: `material-bar` (barras) e `material-sheet` (menu, folha, aviso). Ficam opacos com transparência reduzida ou contraste maior.

## Componentes

Em `components/ui/`.

```tsx
import { Button, buttonClass, Card, EmptyState, Field, Group, PageHeading, Row, Skeleton, Spinner } from '@/components/ui';
import { Menu } from '@/components/ui/menu';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Switch } from '@/components/ui/switch';        // liga/desliga que vale na hora
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';

<Button variant="primary">Salvar</Button>   // primary (um por tela), secondary (padrão), quiet, danger
<Button type="submit">Enviar</Button>       // o padrão é type="button"
<a className={buttonClass('quiet')}>…</a>   // link com cara de botão

<Field label="Nome" name="name" hint="Como aparece na proposta" error={erro} />

<Group title="Pessoas" footer="Explicação curta.">
  <Row>…</Row>
</Group>

<Card className="p-4">…</Card>              // só o que fica sozinho

<SegmentedControl label="Período" value={periodo} onChange={setPeriodo}
  options={[{ value: 'week', label: 'Semana' }, { value: 'month', label: 'Mês' }]} />

<Menu label={`Opções de ${nome}`} items={[
  { label: 'Editar', onSelect: editar },
  { label: 'Excluir', danger: true, onSelect: pedirConfirmacao }
]} />

<Sheet open={aberta} onClose={fechar} title="Excluir proposta?" description="Não dá para desfazer.">…</Sheet>

const notify = useToast();
notify({ message: 'Empresa movida.', onUndo: desfazer });

<EmptyState title="Nada por aqui" description="…" action={<Button variant="primary">Pesquisar</Button>} />
<Spinner label="Salvando…" />   <Skeleton className="h-9 w-full" />
```

- Desfazer no lugar de confirmar. Folha de confirmação só para o que não volta.
- Janela grande com conteúdo que rola (a ficha): reserve `<div data-toast-slot />` abaixo do conteúdo; o aviso entra ali e não cobre botões.
- Movimento: `springs.ui` (`components/motion-primitives.tsx`), sem quique e interrompível. O `MotionConfig` do app já respeita movimento reduzido. Animação em CSS usa `transition`, não `@keyframes`, e precisa de versão com `prefers-reduced-motion`.
- O toque responde ao pressionar (regra global em `:active`); não precisa repetir por componente.

## Menu e busca

Uma área nova entra em `components/destinations.ts`, a única lista lida pelo menu lateral, pela barra e pela
gaveta do celular e pela busca. Um nome só por área. A barra do celular leva três (`bar: true`), mais Buscar e Mais.
Ação nova da busca entra em `lib/command-search.ts`, com `managersOnly` quando o servidor recusa vendedor.

## Contas no aparelho

Cada página leva no `<html>` a conta para a qual foi desenhada, e tudo o que ela envia por `fetch`
diz qual é (`lib/account-page.ts`). O `middleware.ts` recusa o que vier de outra conta. Por isso:

- Envie por `fetch` ou server action. Um `<form method="post">` puro, ou `sendBeacon`, é recusado.
- Quem troca de conta abre um documento novo (formulário para `/api/accounts`), nunca só atualiza a tela.
- Dado de empresa guardado no navegador leva o id da pessoa na chave.

## Não fazer

- Brilho verde ou degradê decorativo no fundo.
- Cartão dentro de cartão. Use um `Group` com linhas.
- Contorno em tudo. Separe com espaço e superfície.
- Rótulo em maiúsculas com letras espaçadas.
- Cor fixa (`text-white`, `#111719`, `bg-black`) em tela convertida.
- Cortar nome ou e-mail com `truncate`; deixe quebrar (`[overflow-wrap:anywhere]`).
- Regra CSS global sem `@layer`: ela vence as classes do Tailwind.

## Tirar uma tela do escopo antigo

Tela não convertida fica preta mesmo com o tema claro: a estrutura a envolve em `data-theme-legacy`.

1. Troque as cores fixas e `--atelier-*` pelos nomes acima (`grep -n "atelier-\|white\|#" arquivo`), inclusive nos componentes, janelas e no `loading` da tela.
2. Troque textos abaixo de 13 px e os componentes repetidos pelos de `components/ui`.
3. Acrescente a rota em `convertedScreens` (`lib/theme.ts`). Vale para as sub-rotas.
4. Cubra a tela em `tests/usage` nos dois modos, com `capture(..., { strict: true })`, e olhe as capturas.

Nenhum botão flutua sobre a tela: o Darwin abre pelo ícone junto da busca (computador), pelo cabeçalho (celular)
ou pela própria busca. O modelo em 3D aparece só em `/agentes`.
Componente usado em telas convertidas e não convertidas pode usar os nomes novos: dentro do escopo antigo eles valem preto.

Entrada, cadastro, convite e primeira configuração já seguem o tema, sempre nas cores do produto: o `<main>` delas leva `data-default-brand`.

Quando a última tela for convertida: apague `convertedScreens`, `followsTheme`, o seletor `[data-theme-legacy]` e o bloco "Old names" do CSS.
