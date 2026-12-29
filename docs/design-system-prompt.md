# Prompt de reprodução da interface do Rotina

Reproduza fielmente a interface web "Rotina" (gestão do dia a dia: contas, gastos, ativos, checklists e lembretes por WhatsApp). Todo o texto da interface é em pt-BR. Não invente telas, cores ou componentes além dos descritos abaixo.

## Stack e base
- React 18 + React Router 6 + Tailwind CSS 3; gráficos com Recharts.
- Tema único escuro (sem tema claro). `color-scheme: dark`, `<meta name="theme-color" content="#131318">`.
- Fonte: Inter Variable (self-hosted) → Inter → system-ui. Ícones: Material Symbols Outlined por ligature, peso 400, FILL 0 por padrão e FILL 1 no estado ativo.
- `* { box-sizing: border-box }`. Scrollbar de 6px: trilho #1f1f25, polegar #464554 (hover #908fa0), raio 3px.

## Tokens de cor (nomes MD3, como estão no tailwind.config)
background/surface/surface-dim #131318 · surface-container-lowest #0e0e13 · surface-container-low #1b1b20 · surface-container #1f1f25 · surface-container-high #2a292f · surface-container-highest/surface-variant #35343a · surface-bright #39383e
on-surface/on-background #e4e1e9 · on-surface-variant #c7c4d7 · outline #908fa0 · outline-variant #464554
primary/surface-tint/primary-fixed-dim #c0c1ff · primary-container #8083ff · primary-fixed #e1e0ff · inverse-primary #494bd6 · on-primary #1000a9 · on-primary-fixed #07006c · on-primary-container #0d0096
secondary #b7c8e1 · secondary-container #3a4a5f · on-secondary #213145 · on-secondary-container #a9bad3
tertiary #4ae176 · tertiary-container #00a74b · tertiary-fixed #6bff8f · on-tertiary #003915
error #ffb4ab · error-container #93000a · on-error #690005 · on-error-container #ffdad6 · inverse-on-surface #303036
Fora dos tokens: amarelo de aviso yellow-400 #facc15; fundo do modal black/60.
Semântica: primary = ação, link, item ativo, série de gráfico; tertiary = pago, alta, sucesso, conectado; error = erro, baixa, limite estourado, Sair.
Opacidades usadas: /5 /10 /15 /20 /30 /40 /50 /60 /80.
Cores de categoria (gráficos): alimentação #984061, restaurante #B4572E, transporte #7E5700, saúde #B3261E, lazer #8E4EC6, compras #2E6BB4, casa #6750A4, assinaturas #7D5260, serviços #386A20, educação #1D6C73, outro #5C5F6E; criadas pelo usuário por hash em #4F6BD8 #C25E8C #2F8F83 #A86B1F #6D5BD0 #3E8E41 #B2453A #5A7D9A. Card "Por categoria" de Gastos usa #c0c1ff #ffb4ab #a8dab5 #f2c078 #80d5df #e8b7d4 #d0bcff #f5a97f.

## Tipografia
Escala Tailwind: 30/700 (valor de destaque, tracking-tight, tabular-nums), 24/700 (h1 de página, valores), 18/600 (título de modal), 16/600 (título de card), 14/500 (corpo, botões, navegação), 12 (secundário; rótulo de campo 12/500 maiúsculo tracking-wide; eyebrow 12/600 maiúsculo em primary), 11 (chips, legendas, rodapé), 10/600 (selos), 9/500 (rótulo da barra inferior). Peso mais comum: 600. Números sempre `tabular-nums`.

## Forma, espaço e efeitos
- Raios: 4px (blocos de skeleton), 8px (logo, botão de ícone 44px), 12px (botões, campos, linhas, toasts), 16px (cards, modal), 24px (card do login), pílula (abas, selos, barras).
- Escala de 4px. Gaps de grid 12px; padding de card 16/20/24px; main 16px (celular) e 24px (md+).
- Cartão "glass": fundo rgba(255,255,255,.05), backdrop-blur 20px, overflow hidden, pseudo-elemento ::before com linear-gradient(45deg, #c0c1ff1a, #8083ff1a), borda 1px outline-variant/50, raio 16px. Sem sombra.
- Sombras só em camadas flutuantes: shadow-2xl (modal, toast, painel do select), shadow-xl (card do login), shadow-lg (tooltip de gráfico).

## Layout do app
- Sidebar (≥768px): fixa, 220px, fundo #0e0e13, borda direita outline-variant/50. Topo com logo: quadrado 32px raio 8px em primary com ícone event_repeat (FILL 1, on-primary-fixed), "Rotina" 14/700 e "Gestão do Dia a Dia" 10px. Itens `.nav-link`: px-3 py-2.5, raio 12px, ícone 20px, 14/500, on-surface-variant; hover on-surface sobre #2a292f; ativo primary sobre #2a292f. Itens: Home, Contas, Gastos, Ativos, Checklists, Notificações, Configurações (+ Admin para admin). Rodapé com botão "Sair" em error, hover error/10.
- Header: sticky, fundo #0e0e13 a 80% + blur 20px, borda inferior outline-variant/30; altura 56px (64px md), padding 16px (24px md); título da seção 14/600 (16px md) à esquerda; botão de ícone help 44×44 à direita (oculto em /como-usar).
- Main: p-4 com 76px embaixo no celular, p-6 no md+. Rodapé só md+: "Rotina v1.0.0 · Gestão do Dia a Dia", 11px, on-surface-variant/50.
- Barra inferior (<768px): fixa, fundo #0e0e13, borda superior outline-variant/50; itens iguais (flex-1), altura ≥56px, ícone 22px sobre rótulo 9/500; ativo em primary com ícone FILL 1, sem fundo. Rótulos curtos: Avisos, Ajustes. Sem Sair.

## Componentes
- `.btn-primary`: px-4 py-2.5, raio 12px, fundo primary, texto on-primary-fixed, 14/600, ícone opcional 18px com gap 8px; hover brightness-110; active scale-95; 200ms. `.btn-ghost`: igual, 14/500, on-surface-variant, hover on-surface sobre #2a292f. `.btn-danger`: fundo error-container, texto on-error-container. Carregando: spinner 16px (borda 2px currentColor, topo transparente) + disabled opacity-50.
- Link de ação: texto primary 12–14/500, hover primary/80, com "→" ou ícone arrow_forward, alvo ≥44px.
- `.input-field`: largura total, ≥48px, fundo #1f1f25, borda outline-variant, raio 12px, px-4 py-3, 16px no celular e 14px do sm em diante, placeholder outline; foco borda primary + ring 1px primary; erro borda e ring error; disabled opacity-50. `.label`: 12/500 maiúsculo tracking-wide, on-surface-variant, margem inferior 6px. Campo de valor com prefixo "R$" absoluto à esquerda. Mensagem de erro 12px error com ícone error 14px.
- Select próprio (variantes campo e chip): gatilho com o visual do campo, ícone opcional e seta expand_more que gira 180°; painel #2a292f, borda outline-variant/60, raio 12px, p-1.5, shadow-2xl, entrada selectIn 150ms (scale .97, -4px); opção marcada com check em primary.
- TabNav (abas de seção pela URL): pílulas ≥44px, px-4, 14/500, ícone 18px; ativa fundo primary e texto on-primary; inativa #1f1f25 e on-surface-variant; faixa com rolagem horizontal sem barra.
- Card de indicador: glass, p-4; linha com rótulo 14/500 on-surface-variant e ícone 24px à direita; valor 24–30/700 tabular; legenda 12px. Variante destaque: borda primary/30, fundo primary/5, hover borda primary/60. StatCard: p-5, ícone em quadrado 36px raio 12px com fundo da cor/15, valor 24/700, rótulo 12/500, fadeIn.
- Linha de conta: p-3/p-4, raio 12px, borda outline-variant/40, fundo #1f1f25/50 (hover cheio); barra vertical 4×40px e ícone em quadrado 40px tingidos de primary (aberta) ou tertiary (paga); nome 14/600; estado 12/500 colorido; valor 14/700 à direita.
- Linhas compactas em card: altura ≥56px, divisores outline-variant/30, chevron_right no fim.
- Selos: 10/600 px-2 py-0.5 pílula em primary/10 + primary; chips 11px em #1f1f25 com borda outline-variant/30; ponto de status 6px (tertiary ativo, outline pausado).
- Barras de progresso: trilho pílula (outline-variant/30 ou #1f1f25), altura 8 ou 12px; preenchimento primary, tertiary ao completar, error ao estourar; largura anima em 700ms.
- Toast: canto inferior direito (24px), empilhados com gap 12px, 280–384px, fundo #2a292f, borda da cor/30, raio 12px, shadow-2xl; ícone 20px (check_circle tertiary, error error, info primary, warning yellow-400), texto 14/500, botão close. Entra da direita em 300ms, fecha sozinho em 3s.
- Modal de confirmação: portal no body, fundo black/60 com blur-sm, card glass max-w-md p-6 shadow-2xl, fadeIn; ícone circular 48px (danger: error-container + delete em error; default: primary/20 + help); título 18/600; descrição 14px; botões à direita (ghost Cancelar + primary ou danger). Esc e clique fora fecham.
- Aviso: card glass com borda yellow-400/40 e fundo yellow-400/5, ícone amarelo, título 14/600, texto 12px, ações .btn-primary + .btn-ghost ≥44px que empilham no celular.
- Skeleton: blocos #2a292f com shimmer (gradiente branco 3%→8%→3%, 1.5s linear infinito); variantes de card, linha e indicador. Carregamento de tela: ícone progress_activity 36px girando em primary.
- Estado vazio: ícone 36px on-surface-variant, frase 14px, ação primária.

## Telas
- Login (fora do layout): tela centralizada, coluna max-w-sm. Marca: quadrado 56px raio 16px em #2a292f com account_balance_wallet 30px em primary, "Rotina" 24/600, "Gestão de contas pessoais" 14px. Card #1f1f25 raio 24px p-6 shadow-xl. Passo 1: "Entrar" 18/500, instrução, campo com prefixo "+55" (fundo #2a292f), botão de largura total "Enviar código via WhatsApp" (primary, texto on-primary, 14/500, hover opacity-90). Passo 2: "Voltar", "Código de verificação", 6 caixas de 44×56 (20/700, centralizado, foco borda primary), "Verificar código", "Reenviar código em Ns" (60s) ou link "Reenviar código".
- Home (max-w 1600px, blocos com 16px entre si, fadeIn): eyebrow "Visão geral", h1 "Seu dia, em foco", subtítulo e link "Minha carteira →"; aviso de checklist pausado; grid de 4 indicadores (1 coluna, 2 do sm, 4 do xl): Patrimônio investido (destaque), Resultado da carteira (tertiary/error), Gastos neste mês, WhatsApp conectado; cards Maiores altas / Maiores baixas (2 colunas no xl); perfil WhatsApp; Gastos neste mês com barra de limite e últimos gastos; Checklist de hoje com progresso e itens marcáveis; "Precisa de você hoje" (rótulo 11/600 maiúsculo com priority_high); Próximos vencimentos.
- Seções com abas (TabNav no topo): Contas (Contas, Análise, Histórico), Gastos (Dia a dia, Compras, Metas), Ativos (Carteira, Análise), Checklists (Checklists, Análise), Admin (Visão geral, Usuários, Mensagens, Erros).
- Formulário de conta em max-w-6xl; Como usar em max-w-3xl; Configurações em cards `.section-card` (glass, raio 16px, p-6): Perfil, Resumo e Orcamento, Notificações, WhatsApp, Comandos no WhatsApp, Dispositivos conectados, Sair da conta.

## Responsividade
Mobile-first com os breakpoints padrão do Tailwind (sm 640, md 768, lg 1024, xl 1280). Abaixo de 768: sem sidebar, barra inferior, header de 56px, sem rodapé. Grids sobem de 1 para 2 colunas no sm e para 4 (indicadores) ou 2 (blocos) no xl. Alvos de toque ≥44px e campos ≥48px em todas as larguras. Use `min-h-dvh` e `min-w-0` nos contêineres flex com rolagem horizontal.

## Movimento
Hover com transition-colors / transition-all 200ms; active scale-95; fadeIn 300ms ease-out (8px para cima) na entrada de páginas, cards e modal; toastIn/toastOut 300ms; selectIn 150ms; barras 700ms; shimmer 1.5s; spinners com animate-spin.

## Mantenha estas particularidades do original
Texto sobre primary em #07006c nos `.btn-primary` e #1000a9 nas abas e no login; marca do login diferente da sidebar; duas paletas de categoria; amarelo yellow-400 fora dos tokens; padding de card variando entre 16, 20 e 24px.
