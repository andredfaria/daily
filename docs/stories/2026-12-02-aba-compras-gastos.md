# Adicionar aba Compras nos Gastos

## Objetivo

Permitir registrar compras (principalmente de internet) numa aba própria dentro de Gastos, com link do produto, valor, dia, categoria e observações — sem perder a conta dupla: a compra é um gasto normal, que soma no total do mês e aparece no Dia a dia.

## Checklist

- [x] Criar migração `033_expenses_purchase` com `kind`, `product_url` e `notes` em `expenses`.
- [x] Aceitar e validar os campos novos no `POST` e `PATCH` de `/api/expenses` (serviço `expensePurchase`).
- [x] Retornar os campos novos e o `totalCompras` no `GET /api/expenses`.
- [x] Estender `Expense`/`DadosGasto` no frontend com `kind`, `product_url` e `notes`.
- [x] Criar a aba `compras` em `/gastos/:aba` com item no TabNav (ícone `shopping_bag`).
- [x] Criar o componente `ComprasGastos` (formulário, lista do mês com botão de abrir link, edição inline e exclusão com confirmação).
- [x] Compras aparecem no Dia a dia com ícone de sacola e contam no total.
- [x] Extrair `SeletorCategoria` para componente próprio (usado por Dia a dia e Compras).
- [x] Documentar a aba na página Como Usar.
- [x] Testes: validação de compra no backend, filtragem/resumo das compras no frontend.
- [x] Validar builds e suítes automatadas.
- [ ] Validar manualmente no navegador com o backend e o banco subindo (migração roda no boot).

## Arquivos

- `backend/src/migrate.ts` — migração `033_expenses_purchase` (kind, product_url, notes).
- `backend/src/services/expensePurchase.ts` — validação de kind, link e observações.
- `backend/src/services/__tests__/expensePurchase.test.ts` — testes da validação.
- `backend/src/routes/expenses.ts` — GET/POST/PATCH com os campos de compra e `totalCompras`.
- `src/types/index.ts` — `Expense` e `ExpensesResponse` com os campos novos.
- `src/api/expenses.ts` — `DadosGasto` com `kind`, `product_url`, `notes`.
- `src/pages/gastos/Gastos.tsx` — aba `compras`, tab, `anotarCompra`/`apagarCompra` e ícone no Dia a dia.
- `src/components/contas/ComprasGastos.tsx` — formulário e lista de compras da aba.
- `src/components/contas/SeletorCategoria.tsx` — seletor extraído do Gastos.
- `src/utils/compras.ts` e `src/utils/__tests__/compras.test.ts` — filtragem e resumo.
- `src/pages/ComoUsar.tsx` — menção à aba Compras.
- `docs/stories/2026-12-02-aba-compras-gastos.md` — esta story.

## Regras

- Compra é gasto: `kind = 'purchase'` entra no total, no limite, nas categorias, nas metas e na lista do Dia a dia.
- Gastos existentes e os criados pelo `/gasto` do WhatsApp continuam `kind = 'expense'` (default da migração).
- `product_url` e `notes` são opcionais; link precisa ser `http(s)://` e até 500 caracteres, observações até 255.
- Edição pelo Dia a dia não envia os campos de compra — o `PATCH` é parcial e preserva link e observações.
- O filtro por mês da página vale para as três abas (estado de mês é compartilhado).

## Validação automatizada

- Frontend: `npm run build` e `npm test` (18 arquivos, 154 testes).
- Backend: `npm run build --prefix backend` e `npm test --prefix backend` (29 suítes, 456 testes).
