# Datas um dia antes na Home e nas Notificações

**Data:** 2026-12-28
**Status:** Concluída

## Contexto

Com o servidor em UTC, como na imagem Docker, a Home e as Notificações mostravam o vencimento um dia antes: a conta de amanhã aparecia como "Hoje" e a de hoje como "Atrasado". O driver do MySQL entregava a coluna `DATE` como objeto, o JSON a transformava em meia-noite UTC e o navegador em São Paulo recuava um dia. As mensagens do WhatsApp sempre saíram com a data certa.

Na mesma tela, a prévia do lembrete era um texto mantido à parte no frontend: dizia "venceu ontem" para a conta do dia e não trazia "Valor estimado" nem a linha do `/paguei`.

## Objetivo

Data igual em todo lugar, e prévia igual à mensagem que sai.

## Solução

- `backend/src/db.ts`: `dateStrings: ['DATE']`. Toda coluna `DATE` sai como `AAAA-MM-DD`, sem hora nem fuso.
- `mensagemDoLembrete` (`services/lembreteConta.ts`) monta o texto para o envio e para o campo `preview` de `GET /api/notifications`, contando os dias a partir do dia do envio. A cópia do frontend saiu.
- "Em N dias" na Home conta dias de calendário, não horas.
- Notificações espera a criação dos lembretes dos próximos 30 dias antes de listar. Na primeira visita do dia a lista saía incompleta.
- Nenhuma consulta usa mais `CURDATE()`, que é o dia do banco. Depois das 21h ele já é amanhã: o botão "Disparar Notificações de Hoje" não achava os lembretes do dia, a lista de próximos escondia o que ainda ia sair e as janelas de 7 e 30 dias dos checklists andavam um dia. O disparo automático não era afetado, porque os horários oferecidos vão até as 18h.
- O gerador de vencimentos e a análise de contas usam `hojeSP()` (`services/datas.ts`) no lugar do relógio do servidor. Depois das 21h, a conta semanal cadastrada para vencer amanhã começava só na semana seguinte, e mudar o valor de uma conta não alcançava o vencimento de hoje. No último dia do mês, a análise já mostrava o mês seguinte.
- Conta nova começa com a antecedência definida em Configurações. O campo era salvo, mas toda conta nascia com 3 dias.

## Checklist

- [x] Teste de integração: data sem hora e prévia igual ao texto enviado
- [x] Testes de `formatRelativeDate`
- [x] Teste que falha se alguma consulta voltar a usar `CURDATE()`
- [x] Testes de integração com o relógio às 22h30: conta semanal, mudança de valor e último dia do mês
- [x] Testes de integração rodam em UTC, como o container
- [x] Todas as suítes de integração também com o servidor num fuso em que o dia já virou
- [x] Todas as rotas de leitura conferidas: nenhuma devolve data como meia-noite UTC
- [x] Conferido na tela, com o navegador em São Paulo e a API em UTC

## Arquivos

- `backend/src/db.ts`, `backend/src/dispatcher.ts`, `backend/src/routes/notifications.ts`, `backend/src/services/lembreteConta.ts`
- `backend/src/services/datas.ts`, `backend/src/services/occurrenceGenerator.ts`, `backend/src/services/financialAnalytics.ts`
- `backend/src/routes/checklists.ts`, `backend/src/routes/analytics.ts`, `backend/src/routes/occurrences.ts`, `backend/jest.integracao.config.js`
- `backend/src/__integracao__/rotas.test.ts`, `backend/src/services/__tests__/fundacao.test.ts`
- `src/utils/format.ts`, `src/utils/__tests__/format.test.ts`, `src/types/index.ts`
- `src/pages/Notificacoes.tsx`, `src/pages/BillForm.tsx`, `src/pages/Configuracoes.tsx`
