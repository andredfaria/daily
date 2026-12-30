# Design System Master File — Rotina

> **Como usar:** Antes de construir uma página específica, verifique se existe `design-system/rotina/pages/[nome-da-pagina].md`.
> Se o arquivo existir, suas regras **sobrescrevem** este Master.
> Se não existir, siga rigorosamente as regras abaixo.

---

**Projeto:** Rotina  
**Categoria:** Gerenciador de Finanças Pessoais  
**Tema:** Dark Mode OLED — Material Design 3 adaptado  
**Stack:** React + Vite + TypeScript + Tailwind CSS  
**Última atualização:** 2026-12-28

---

## Tokens de Cor (Tailwind aliases)

Tema escuro único, sem tema claro. Os hex abaixo vêm do próprio código e não devem ser alterados.

### Superfícies e texto

| Token Tailwind               | Hex       | Uso                                                     |
|-----------------------------|-----------|---------------------------------------------------------|
| `background`                | `#131318` | Fundo da página, body, meta theme-color                 |
| `surface`                   | `#131318` | Mesmo que background                                    |
| `surface-dim`               | `#131318` | Overlay escuro / fundo base                             |
| `surface-container-lowest`  | `#0e0e13` | Sidebar, barra inferior, header (com opacidade 80%)     |
| `surface-container-low`     | `#1b1b20` | Definido no tema, sem uso nos componentes               |
| `surface-container`         | `#1f1f25` | Inputs, card do login, chips, trilho da scrollbar, tooltip de gráfico |
| `surface-container-high`    | `#2a292f` | Hover, item de navegação ativo, toast, skeleton         |
| `surface-container-highest` | `#35343a` | Superfície de destaque                                  |
| `surface-variant`           | `#35343a` | Mesmo valor de surface-container-highest                |
| `surface-bright`            | `#39383e` | Superfície ainda mais clara                             |
| `outline-variant`           | `#464554` | Bordas (`/20` a `/50`) e grades de gráfico              |
| `outline`                   | `#908fa0` | Placeholder, estado inativo                             |
| `on-surface`                | `#e4e1e9` | Texto principal                                         |
| `on-background`             | `#e4e1e9` | Texto principal sobre background                        |
| `on-surface-variant`        | `#c7c4d7` | Texto secundário e ícones                               |
| `inverse-on-surface`        | `#303036` | Texto sobre superfícies invertidas                      |

### Marca e estado

| Token Tailwind             | Hex       | Uso                                                                 |
|---------------------------|-----------|---------------------------------------------------------------------|
| `primary`                 | `#c0c1ff` | Ação, link, item ativo, série de gráfico (lavanda)                  |
| `primary-container`       | `#8083ff` | Gradiente do glass                                                  |
| `primary-fixed`           | `#e1e0ff` | Fixed primary                                                       |
| `inverse-primary`         | `#494bd6` | Primary invertido                                                   |
| `on-primary`              | `#1000a9` | Texto sobre primary (abas, login)                                   |
| `on-primary-fixed`        | `#07006c` | Texto do `.btn-primary` e do logo                                   |
| `secondary`               | `#b7c8e1` | Cor secundária                                                      |
| `secondary-container`     | `#3a4a5f` | Container secundário                                                |
| `on-secondary`            | `#213145` | Texto sobre secondary                                               |
| `on-secondary-container`  | `#a9bad3` | Texto sobre secondary container                                     |
| `tertiary`                | `#4ae176` | Verde: pago, alta, sucesso, conectado                               |
| `tertiary-container`      | `#00a74b` | Container terciário                                                 |
| `on-tertiary`             | `#003915` | Texto sobre tertiary                                                |
| `error`                   | `#ffb4ab` | Coral: erro, baixa, limite estourado, Sair                          |
| `error-container`         | `#93000a` | Container de erro                                                   |
| `on-error`                | `#690005` | Texto sobre error                                                   |
| `on-error-container`      | `#ffdad6` | Texto sobre error container                                         |
| `warning`                 | `#facc15` | Toast de aviso, checklist pausado, "sem envio hoje", status Pendente |

### Cores fora dos tokens

- **Fundo do modal:** `bg-black/60` + `backdrop-blur-sm` (não alterar; é a única exceção de cor sólida fora dos tokens).
- **`orange-400` (`#fb923c`):** cor do Tailwind usada só nas sequências (`local_fire_department`) de checklist. Mantida como está porque tem mais de 1 ou 2 usos (5 ocorrências em 4 arquivos):
  - `src/pages/checklists/ChecklistsAnalise.tsx` — StatCard "Sequência Atual" (`text-orange-400` e `bg-orange-400/15`);
  - `src/components/checklist/analise/ConstanciaCard.tsx` — ícone da sequência no cabeçalho;
  - `src/components/checklist/LinhaItemHoje.tsx` — ícone de dias seguidos na linha do item;
  - `src/components/checklist/analise/ChecklistItemRanking.tsx` — ícone de dias seguidos no ranking.
- **Classe de ativo nos gráficos** (`CORES_CLASSE` em `src/utils/assetAnalytics.ts`): ação `#c0c1ff`, FII `#7fd8a0`, cripto `#facc15`, renda fixa `#4aa8d8`. O azul foi escolhido pela distância para os outros três, inclusive em daltonismo.
- **Opacidades permitidas:** `/5`, `/10`, `/15`, `/20`, `/30`, `/40`, `/50`, `/60`, `/80`, sempre sobre `primary`, `tertiary`, `error`, `warning` ou `outline-variant`.

---

## Cores de categoria

Valores fixos em `src/utils/categoryColors.ts` (não mudar).

Várias destas cores ficam abaixo de 3:1 sobre o card. Por isso a cor nunca aparece sozinha nem pinta texto ou ícone: ela é ponto, barra ou fatia, sempre ao lado do nome e do valor.

### Categorias padrão

| Categoria   | Hex       |
|-------------|-----------|
| alimentação | `#984061` |
| restaurante | `#B4572E` |
| transporte  | `#7E5700` |
| saúde       | `#B3261E` |
| lazer       | `#8E4EC6` |
| compras     | `#2E6BB4` |
| casa        | `#6750A4` |
| assinaturas | `#7D5260` |
| serviços    | `#386A20` |
| educação    | `#1D6C73` |
| outro       | `#5C5F6E` |

### Categorias criadas pelo usuário (por hash da chave)

`#4F6BD8` · `#C25E8C` · `#2F8F83` · `#A86B1F` · `#6D5BD0` · `#3E8E41` · `#B2453A` · `#5A7D9A`

### Card "Por categoria" de Gastos (`src/utils/gastosCategorias.ts`)

`#c0c1ff` · `#ffb4ab` · `#a8dab5` · `#f2c078` · `#80d5df` · `#e8b7d4` · `#d0bcff` · `#f5a97f`

### Gráfico Dia a dia

- Série: `#c0c1ff`
- Grade: `#464554`
- Eixo: `#c7c4d7`
- Linha de referência: `#908fa0`
- Tooltip: fundo `#1f1f25`

---

## Tipografia

- **Família:** só Inter Variable, self-hosted (`@fontsource-variable/inter`, importada em `src/main.tsx`) → `Inter` → `system-ui`. Comando e código também saem em Inter; `font-mono` não é usado. Não usar `@import` do Google Fonts.
- **Números:** sempre com `tabular-nums`.
- **Pesos:** `400`, `500` e `600`. `font-bold` não existe na configuração.
- **Contraste:** todo texto passa em WCAG AA (4,5:1). `outline` (`#908fa0`) dá 4,17:1 sobre o glass: serve para borda e ícone, nunca para texto. Texto de apoio e placeholder usam `on-surface-variant`.

A escala é fechada em cinco tamanhos. O `tailwind.config.ts` só tem estes, e `src/utils/__tests__/escala.test.ts` acusa classe de fora:

| Classe      | Tamanho / linha | Uso                                                                    |
|-------------|-----------------|------------------------------------------------------------------------|
| `text-3xl`  | 32 / 40px       | O elemento dominante da tela, um por tela; `h1` do login e das boas-vindas |
| `text-xl`   | 20 / 28px       | Título da página (`h1` do header), título de seção (`h2`), valor de card |
| `text-base` | 16 / 24px       | Nome e valor do item em cards repetidos (conta, ativo, checklist); campo no celular |
| `text-sm`   | 14 / 21px       | Corpo, botões, navegação, rótulo de campo                              |
| `text-xs`   | 12 / 18px       | Apoio: legenda, selo, chip, eixo de gráfico, barra inferior            |

---

## Hierarquia

- **Um dominante por tela.** É o número que a pessoa veio ver, em 32px: `Destaque` (solto na página) ou `StatCard` com `destaque` (primeiro da grade, linha inteira). Tela sem número (formulário, lista de notas) tem o botão primário como dominante.
- **Uma ação primária por tela:** `.btn-primary` é o único fundo `primary` cheio. Ação de card é `.btn-secondary` (Configurações, Medidas) ou `.btn-ghost`; a destrutiva fora do modal é `.btn-ghost` com `text-error`.
- **Selecionado não é primário:** aba, filtro e segmento ativos usam `bg-primary/15 text-primary`.
- **Cor só quando informa.** Ícone de `StatCard` e selo de card são neutros; verde e vermelho ficam para resultado, situação e alerta (`alerta` no `StatCard`).
- **O normal não ganha selo.** Conta fixa e ativa, checklist ativo: sem selo. Só aparece o que foge disso (Variável, Inativa, Pausado, Compartilhada).

---

## Espaçamento

Cinco valores, para `padding`, `margin`, `gap` e `space-*`. Classe fora da lista não gera CSS:

| Classe | Valor | Uso                                                                   |
|--------|-------|-----------------------------------------------------------------------|
| `1`    | 4px   | Entre título e legenda, dentro de selo                                |
| `2`    | 8px   | Ícone e texto, itens de lista, chips lado a lado                      |
| `4`    | 16px  | Entre cards da mesma grade, dentro do card e margem da página no celular |
| `6`    | 24px  | Dentro do card em `md+`; entre seções no celular                      |
| `8`    | 32px  | Margem da página e entre seções em `md+`; estado vazio                |

- **Página:** `space-y-6 md:space-y-8`. **Card:** `p-4 md:p-6`. **Grade:** `gap-4`.
- **Bordas:** o `main` dá 16px no celular e 32px em `md+`, a mesma margem do título no header. Nada encosta na borda; faixa que rola na horizontal (abas) vai até ela de propósito.
- **Alinhamento:** tudo parte da esquerda, inclusive o seletor de mês.
- **Exceções que não são respiro:** `pl-afixo`/`pr-afixo` (44px) e `pr-afixo-duplo` (84px) guardam o lugar do R$, do % e do botão limpar no campo; áreas seguras do iPhone; a folga da barra inferior; o recuo que alinha o texto ao rótulo em `ChecklistItemRanking` e `AlocacaoPorTipo`.

---

## Raios

| Raio            | Valor  | Uso                                                         |
|-----------------|--------|-------------------------------------------------------------|
| `rounded`       | 4px    | Skeleton de valor                                           |
| `rounded-lg`    | 8px    | Logo, botão de ícone 44×44                                  |
| `rounded-xl`    | 12px   | Botões, campos, linhas, toasts, atalhos do header           |
| `rounded-2xl`   | 16px   | Cards, modal                                                |
| `rounded-3xl`   | 24px   | Card do login (e onboarding)                                |
| `rounded-full`  | 9999px | Abas, selos, barras de progresso                            |

---

## Dimensões fixas

| Elemento                 | Dimensão                                                        |
|--------------------------|-----------------------------------------------------------------|
| Sidebar                  | `220px` em `md+`                                                |
| Header                   | `56px`; `64px` em `md+`                                         |
| Barra inferior           | altura mínima `56px`, ícone `20px`, rótulo `12px`               |
| Campo                    | altura mínima `48px`                                            |
| Alvo de toque            | mínimo `44×44px`                                                |
| Conteúdo da página       | `max-w-[1440px]`, no `Layout`                                   |
| Modal                    | `max-w-md` (`448px`)                                            |
| Login                    | `max-w-sm` (`384px`)                                            |
| Toast                    | largura entre `280px` e `384px`                                 |
| Dígito OTP               | `44×56px` por dígito                                            |

---

## Elevação

Cards não têm sombra: a profundidade vem da borda `border-outline-variant/50` + glass.

```css
/* glass-card */
background: rgba(255, 255, 255, 0.05);
backdrop-filter: blur(20px);
/* ::before */
background: linear-gradient(45deg, #c0c1ff1a, #8083ff1a);
```

- `shadow-2xl`: modal, toast, painel do `Select`
- `shadow-xl`: card do login (e onboarding)
- `shadow-lg`: tooltip de gráfico
- Nenhuma outra sombra é permitida.
- Blur de `20px` no glass e no header sticky.
- Scrollbar de `6px`: trilho `#1f1f25` (`surface-container`), polegar `#464554` (`outline-variant`), hover `#908fa0` (`outline`), raio `3px`.
- Fundo do modal: `bg-black/60` + `backdrop-blur-sm`.

---

## Componentes Canônicos

### Classes utilitárias globais (index.css)

```css
/* Cartão com glassmorphism */
.glass-card {
  background: rgba(255, 255, 255, 0.05);
  backdrop-filter: blur(20px);
  position: relative;
  overflow: hidden;
}
.glass-card::before {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(45deg, #c0c1ff1a, #8083ff1a);
  pointer-events: none;
  z-index: 0;
}

/* Seção principal */
.section-card → .glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6
```

### Botões

```
.btn-primary  → bg-primary text-on-primary-fixed rounded-xl px-4 py-2 font-semibold text-sm
.btn-secondary → bg-primary/15 text-primary rounded-xl px-4 py-2 font-semibold text-sm (ação de card)
.btn-ghost    → text-on-surface-variant hover:bg-surface-container-high rounded-xl px-4 py-2 text-sm
.btn-danger   → bg-error-container text-on-error-container rounded-xl px-4 py-2 font-semibold text-sm

As quatro classes já trazem min-h-[44px].
```

### Inputs

```
.input-field → bg-surface-container border border-outline-variant rounded-xl px-4 py-2 text-base sm:text-sm
             Altura mínima: 48px (`min-h`)
             Em mobile, sempre usar input-field padrão (nunca < 44px)
```

### Componentes compartilhados (`src/components/ui`)

Antes de criar um elemento novo, veja se um destes serve:

| Componente       | Para quê                                                                                  |
|------------------|-------------------------------------------------------------------------------------------|
| `Modal`          | Pergunta de sim ou não                                                                    |
| `Painel`         | Janela com conteúdo livre: folha que sobe do rodapé no celular, centralizada no computador |
| `Segmentado`     | Escolha única entre poucas opções curtas, lado a lado                                     |
| `Interruptor`    | Liga e desliga; a linha inteira é a área de toque                                         |
| `BotaoIcone`     | Botão só de ícone, 44×44, com `rotulo` obrigatório                                        |
| `Select`         | Lista de opções com ícone                                                                 |
| `TabNav`         | Abas que são rotas                                                                        |
| `SeletorMes`, `SeletorAno` | Navegar entre meses ou anos                                                     |
| `Destaque`       | O número dominante da tela, 32px, com rótulo e apoio                                      |
| `StatCard`       | Número com ícone e legenda; `destaque` no dominante, `alerta` no que pede atenção          |
| `BarraProgresso` | Progresso com rótulo para leitor de tela                                                  |
| `EstadoVazio`    | Tela ou lista sem nada ainda, com o próximo passo                                         |
| `AvisoErro`      | Falha ao carregar, com "Tentar de novo"                                                   |

`Modal`, `Painel` e `MenuMais` usam `hooks/useDialogo.ts` (foco preso, Esc, volta do foco e página parada). Janela nova também usa.

### Navigation

- **Desktop** (`md+`): Sidebar fixa à esquerda, `w-[220px]`, `bg-surface-container-lowest`
- **Mobile** (`< md`): Bottom nav fixa na base, `min-h-[56px]`, com ícone 20px + label 12px inteiro (sem abreviar)
- **Bottom nav:** no máximo 4 itens — Home, Contas, Gastos, Checklists (`mobile: 'barra'` em `navItems`)
- **Atalhos no header (mobile):** Ativos, Notificações e Configurações viram ícones 44×44 no canto direito (`mobile: 'topo'`). Ativo: `text-primary` sobre `bg-surface-container-high`, ícone `FILL: 1`
- **Mais (mobile):** Planejamento, Diário, Admin (só admin) e Como usar abrem pelo ícone `apps`, o último do header (`mobile: 'mais'`, folha `MenuMais`). Destino novo entra aqui; a barra e o topo já estão cheios
- **Active state:** `text-primary` + ícone com `FILL: 1`

---

## Responsividade — Mobile First

### Breakpoints

| Breakpoint | Largura  | Contexto                            |
|-----------|----------|--------------------------------------|
| (base)    | 0–767px  | **Mobile — design primário**        |
| `md`      | 768px+   | Tablet e desktop compacto           |
| `lg`      | 1024px+  | Desktop padrão                      |
| `xl`      | 1280px+  | Desktop largo                       |

### Regras Mobile First obrigatórias

1. **Todos os layouts começam em coluna única** (`grid-cols-1`, `flex flex-col`)
2. **Touch targets mínimos:** `min-h-[44px] min-w-[44px]` em todos os elementos interativos
3. **Bottom nav** consome 56px + safe area na base — todo scroll content precisa de `pb-[88px] md:pb-8` (já no `Layout`)
4. **Header sticky** consome 56px no topo — usar `pt-0` pois o Layout já gerencia
5. **Nunca usar `min-h-screen`** — sempre `min-h-dvh` para compatibilidade com iOS Safari
6. **Viewport:** `width=device-width, initial-scale=1` no index.html (já configurado)
7. **Sem scroll horizontal** — verificar em 375px (iPhone SE)

### Grid padrão por contexto

```
Dashboard stats:    grid-cols-2 md:grid-cols-3 (ou 4), com o destaque em col-span-full
Card grid:          grid-cols-1 md:grid-cols-2
Form split:         col-span-12 lg:col-span-7 / lg:col-span-5
Config split:       col-span-12 lg:col-span-8 / lg:col-span-4
Full width layout:  xl:grid-cols-3 (2/3 + 1/3 em XL, coluna única abaixo)
Card grid 3-up:     grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 (carteira de ativos)
```

> **Por que a carteira foge do `Card grid` padrão.** O `md:grid-cols-2` acima não
> desconta a sidebar de 220px. Em `md` (768px) a largura útil é
> `768 − 220 − 64 = 484px`, então duas colunas dão 234px de card — mais estreito
> que os 343px que o mesmo card tem num telefone de 375px. Onde o card precisa de
> três colunas, o corte é em `xl`: 1280px rende 321px por card, e 1366px rende
> 350px. Antes de escolher breakpoint, faça a conta `viewport − 220 − 64`.

---

## Efeitos Visuais

- **Glassmorphism:** `glass-card` + `backdrop-blur-xl` + `bg-white/5`
- **Borda:** `border border-outline-variant/50` em cards normais
- **Borda ativa:** `border-primary/30` em hover/focus de cards
- **Shimmer skeleton:** `.shimmer-bg` com `animation: shimmer 1.5s infinite linear`
- **Animações de entrada:** `animate-fadeIn` (opacidade + translateY 8px, 300ms)
- **Slide lateral:** `animate-slideIn` (opacidade + translateX 20px, 300ms)
- **Fundo do modal:** `bg-black/60` + `backdrop-blur-sm`
- **Bordas coloridas por status:**
  - Pago: `border-tertiary/50` + barra `bg-tertiary`
  - Pendente: `border-warning/50` + barra `bg-warning`
  - Atrasado: `border-error/50` + barra `bg-error`

---

## Padrões de Status / Badges

| Status    | Fundo                 | Texto                  |
|-----------|-----------------------|------------------------|
| Pago      | `bg-tertiary/15`      | `text-tertiary`        |
| Pendente  | `bg-warning/15`       | `text-warning`         |
| Atrasado  | `bg-error/15`         | `text-error`           |
| Inativo   | `bg-surface-variant`  | `text-on-surface`      |
| Categoria, forma de pagamento, parcelas | `bg-surface-variant` | `text-on-surface-variant` |

---

## Sistema de Ícones

- **Biblioteca:** Material Symbols Outlined por ligature
- **Tag:** `<span aria-hidden="true" className="material-symbols-outlined">`. A fonte é por ligature: sem o `aria-hidden`, o leitor de tela lê o nome do ícone em inglês
- **Ícone que diz algo sozinho** (ex.: gasto anotado pelo WhatsApp): `role="img"` + `aria-label` + `title`, sem `aria-hidden`
- **Peso:** `400`; `FILL 0` por padrão
- **Filled:** somente no estado ativo (barra inferior, atalhos do header, logo), via `style={{ fontVariationSettings: "'FILL' 1" }}`
- **Tamanho:** classes `text-icone-*`, separadas das de texto

### Escala única de tamanhos

| Classe          | Tamanho | Uso                                                         |
|-----------------|---------|-------------------------------------------------------------|
| `text-icone-sm` | 16px    | Junto de texto de 12–14px, dentro de selos                  |
| `text-icone-md` | 20px    | Botões, linhas de lista, sidebar, barra inferior e header   |
| (sem classe)    | 24px    | Padrão: cabeçalhos de card                                  |
| `text-icone-xl` | 40px    | Estados vazios e ilustrações de status                      |

### Ícones de referência

`home`, `receipt_long`, `payments`, `trending_up`, `checklist`, `notifications`, `settings`, `admin_panel_settings`, `event_repeat` (logo), `help`, `logout`, `account_balance`, `account_balance_wallet`, `monitoring`, `wifi`, `chevron_right`, `arrow_forward`, `arrow_back`, `add`, `check_circle`, `error`, `warning`, `info`, `close`, `delete`, `progress_activity` (spinner), `celebration`, `event_busy`.

- **❌ NUNCA** usar emojis como ícones estruturais (ícones de navegação, status, ações)
- **❌ NUNCA** misturar filled/outline no mesmo nível hierárquico

---

## Acessibilidade

Auditada em 2026-12-28 em todas as telas, no celular e no computador (`docs/stories/2026-12-28-acessibilidade.md`).

- **Títulos:** o `h1` é o título do header, que também vai para a aba do navegador; página nova entra em `pageTitles` (`Header.tsx`). Título de card é `h2`; `h3` só dentro de um bloco que já tem `h2`. Tela fora do Layout traz o próprio `<main>` e o próprio `h1`.
- **Foco:** o anel de 2px em `primary` vale para tudo e vem do `index.css`. Não usar `focus:outline-none` sem pôr outro sinal no lugar.
- **Toque:** 44×44 também em link de texto fora de parágrafo: `inline-flex items-center min-h-[44px]`, com margem negativa se empurrar o layout. Sete dias da semana não cabem numa linha de 375px: `grid-cols-4 sm:grid-cols-7`.
- **Contraste:** texto secundário é `text-on-surface-variant` sem opacidade; `outline` só em placeholder e ícone inativo. Item apagado (inativo, fora do filtro) fica em `opacity-75`, ou `opacity-85` se tiver selo.
- **Nome acessível:** botão com texto não leva `aria-label`; o que faltar entra em `sr-only`. O rótulo tem de conter o texto que aparece.
- **Cor nunca sozinha:** estado, categoria e alta ou baixa sempre trazem texto, sinal ou ícone.
- **Movimento:** o `index.css` desliga animações para quem pede menos movimento no sistema.

---

## Anti-Patterns (PROIBIDO)

- ❌ `min-h-screen` — usar `min-h-dvh`
- ❌ Emojis como ícones estruturais (navegação, status, ação)
- ❌ Touch targets < 44×44px
- ❌ Texto corrido < 14px (`text-sm`); 12px é só apoio
- ❌ Dois elementos em `text-3xl` na mesma tela
- ❌ Scroll horizontal no mobile (verificar em 375px)
- ❌ Layout-shifting em hover (evitar `scale` que desloca outros elementos)
- ❌ Contraste de texto < 4.5:1
- ❌ Estados de foco invisíveis
- ❌ Múltiplos CTAs primários na mesma tela
- ❌ Fundo claro (`#fff` / `#F8FAFC`) — projeto é totalmente dark

---

## Checklist Pré-Entrega

- [ ] Nenhum emoji como ícone estrutural (usar Material Symbols)
- [ ] Todos os botões interativos com `min-h-[44px]`
- [ ] Verificado em 375px (iPhone SE) sem scroll horizontal
- [ ] `min-h-dvh` em vez de `min-h-screen`
- [ ] Conteúdo não escondido atrás do bottom nav (`pb-[88px] md:pb-8` (já no `Layout`) no main)
- [ ] Texto body mínimo `text-sm` (14px)
- [ ] Números com `tabular-nums`
- [ ] Ícones na escala única (`text-icone-*`)
- [ ] Focus states visíveis para navegação por teclado
- [ ] Ícone decorativo com `aria-hidden="true"`
- [ ] Um `h1` por página (o do header) e cards em `h2`
- [ ] Tokens semânticos usados (não hex hardcoded nos componentes)
- [ ] Transições suaves (150–300ms) em todos os estados interativos
- [ ] `cursor-pointer` em todos os elementos clicáveis
