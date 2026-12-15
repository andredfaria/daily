# Máscara no campo de valor (dinheiro)

## Objetivo

Corrigir o bug do campo de valor: clicar no fim do campo e digitar não fazia nada — o usuário tinha que apagar para conseguir colocar outro valor — e passar o campo de dinheiro a usar máscara, com os dígitos entrando pela direita (centavos) e o milhar formatando ao vivo.

## Checklist

- [x] Criar `mascaraMoeda`, `agruparMilhar`, `contarDigitos` e `posicaoDoCursor` em `src/utils/numberInput.ts`.
- [x] `NumberField` em modo `currency`: exibe e emite o valor mascarado (mesmo quando o estado do formulário guarda o valor sem milhar), recoloca o cursor pela contagem de dígitos à direita e fecha o valor no blur e nas setas com a máscara.
- [x] Selecionar tudo ao focar (Tab, autofoco e clique de fora); clicar com o campo já focado posiciona o cursor normalmente.
- [x] Remover o eco "R$ 1.234,56" abaixo do campo — a máscara já mostra o milhar.
- [x] Placeholder do valor real da conta (`ContasLista`) passa a usar a máscara.
- [x] Testes da máscara: centavos, milhar, zero à esquerda, idempotência, limite de dígitos, "nenhuma tecla de dígito é descartada", leitura pelo `parseNumericInput`, casas informadas e posição do cursor.
- [x] Validar `npm test` (20 arquivos, 187 testes) e `npm run build`.
- [x] Validar o comportamento no Chrome real com o componente montado: tecla no fim com centavos cheios, digitação no meio com o cursor, backspace, colar número formatado, seleção ao focar (Tab e clique), clique já focado, blur e modo `integer` — 13/13 verificações passaram.
- [ ] Passada humana no app com backend subindo ( `/gastos/compras` e os demais campos de dinheiro).

## Arquivos

- `src/utils/numberInput.ts` — `mascaraMoeda` (dígitos = centavos + milhar ao vivo), `agruparMilhar`, `contarDigitos`, `posicaoDoCursor` e a documentação de formatação.
- `src/utils/__tests__/numberInput.test.ts` — testes das funções novas.
- `src/components/ui/NumberField.tsx` — máscara, cursor, seleção ao focar e remoção do eco.
- `src/pages/contas/ContasLista.tsx` — placeholder mascarado.
- `docs/stories/2026-12-13-mascara-valor-currency.md` — esta story.

## Regras

- Em dinheiro os dígitos são centavos: digitar `150` mostra `0,15` e R$ 150,00 é digitado `15000`. O campo termina sempre com vírgula e duas casas, por isso nenhuma tecla é descartada — era exatamente o corte de centavos (`'12,345'` → `'12,34'`) que travava o campo com o valor já preenchido.
- A máscara só depende dos dígitos do texto: é idempotente e continua legível para `parseNumericInput` (`"1.234,56"` → `1234.56`), então salvar não muda.
- O estado do formulário continua string; o campo aceita valor semeado sem milhar (`"1234,56"`) e a exibição mascara.
- Fora do dinheiro (`integer` e `decimal`) nada muda: a normalização continua acontecendo no blur.
- Estados semeados em dinheiro usam `formatNumericInput(..., { padDecimals: true })` — invariante que a máscara pressupõe (duas casas sempre preenchidas).

## Validação automatizada

- Frontend: `npm test` (20 arquivos, 187 testes) e `npm run build`.
- Navegador (Chrome headless, componente montado, harness temporário removido ao final): digitar `8990` → `89,90`; teclar `5` no fim → `899,05` (antes não mudava nada); `123456` → `1.234,56`; dígito no meio → cursor logo após ele (`12.934,56`, cursor 4); backspace no fim → `123,45`; focar/`Tab` → seleção total; clique desfocado → foca e seleciona; clique já focado → cursor reposicionado; colar `R$ 1.234,56` → `1.234,56`; 14 teclas seguidas sem nenhuma descartada; blur → `0,01`; campo `integer` continua descartando letras.
