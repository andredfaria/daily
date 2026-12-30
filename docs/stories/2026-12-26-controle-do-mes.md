# Controle do mês: limites por categoria, saldo, metas de economia e assinaturas

**Data:** 2026-12-26
**Status:** Concluído

## Contexto

O app somava contas e gastos, mas não dizia quanto sobra no mês, em qual categoria o dinheiro passa do planejado nem quanto as assinaturas custam por ano. Corrigir um lançamento errado pelo WhatsApp exigia abrir o app.

## Objetivo

Responder "quanto sobra?", "onde passou?" e "quanto falta para o que eu quero?" sem planilha.

## Solução

- **Limite por categoria** (Gastos › Metas): vale para todo mês. O aviso sai no tick das 9h ao passar de 80% e de 100%, uma vez por mês e nível, com as categorias juntas numa mensagem.
- **Saldo do mês** (Planejamento › Saldo): receitas menos contas (pagas e em aberto) menos gastos. Receita é de uma vez ou mensal; mudar ou excluir a mensal vale do mês aberto em diante. O que foi guardado em metas aparece só como informação.
- **Metas de economia** (Planejamento › Economias): valor-alvo, data opcional, depósitos e retiradas, quanto falta e quanto por mês.
- **Assinaturas** (Planejamento › Assinaturas): gastos que se repetem com o mesmo nome, valor parecido e intervalo regular, mais as contas da categoria Assinaturas. Dá para tirar da lista o que não é assinatura.
- **Variação de conta:** ao pagar ou informar o valor, compara com a média dos últimos 3 pagamentos (mínimo 2). O limite padrão é 20% e muda em Configurações. Aparece no app, no `/paguei` e no Histórico.
- **WhatsApp:** `/gasto` mostra o total e o limite da categoria; `/desfazer` reverte o último `/gasto`, `/marcar` ou `/paguei` em até 24 horas.
- **Desfazer exclusão:** apagar um gasto é imediato, e o aviso traz Desfazer por 8 segundos, no lugar da janela de confirmação.
- **Navegação:** Planejamento entra na barra lateral. No celular, um ícone "Mais" no cabeçalho reúne os destinos que não cabem na barra inferior.

## Decisões

- Conta em aberto já desconta do saldo: o dinheiro está comprometido.
- `/desfazer` volta um passo só, para não apagar em cadeia por engano.
- A categoria sem limite continua sem aviso; o limite geral de gastos não muda.

## Checklist

- [x] Migration `046_controle_do_mes`, idempotente.
- [x] Rotas em `/api/planejamento`, com Zod e teste de integração.
- [x] Telas conferidas a 375 px e no desktop, sem rolagem lateral.
- [x] Corrigido no caminho: "0" solto em Configurações quando o resumo semanal estava desligado.

## Arquivos

- `backend/src/services/` — `orcamentoCategoria.ts`, `orcamentoCategoriaStore.ts`, `receitas.ts`, `economias.ts`, `assinaturas.ts`, `variacaoContaMath.ts`, `variacaoContaStore.ts`, `planejamentoStore.ts`, `desfazer.ts`, `datas.ts`
- `backend/src/routes/planejamento.ts`, `backend/src/middleware/rota.ts`
- `src/pages/planejamento/`, `src/components/planejamento/`, `src/components/contas/OrcamentoCategorias.tsx`
- `src/components/Layout/MenuMais.tsx`, `src/hooks/useDialogo.ts`
