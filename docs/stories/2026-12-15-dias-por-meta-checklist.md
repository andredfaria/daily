# Dias por meta no checklist

**Data:** 2026-12-15
**Status:** Concluído

## Contexto

O checklist tinha recorrência só no nível do checklist: ou todas as metas eram
enviadas nos mesmos dias, ou nenhuma. Quem tem metas de rotinas diferentes
(ex.: academia seg/qua/sex, remédio todo dia) precisava de duas checklists ou
recebia enquetes com metas que não faziam sentido naquele dia.

## Objetivo

- Cada meta pode herdar os dias padrão do checklist ou ter os próprios dias.
- Dias próprios podem estender além do padrão (uma meta diária num checklist
  de dias úteis, por exemplo).
- A enquete do WhatsApp só é enviada quando há pelo menos 2 metas ativas no dia
  (limite do próprio WhatsApp); nos demais dias o app explica por que não houve
  envio, em vez de mandar uma enquete de uma opção só.
- Histórico continua correto: dia em que a meta não foi enviada não pode
  aparecer como "não marcada" nem quebrar a sequência.

## Solução

### Banco

- `034_checklist_items_recurrence`: `checklist_items.recurrence_type`
  `ENUM('inherit','daily','weekdays','custom') DEFAULT 'inherit'` e
  `recurrence_days JSON NULL`. O default `inherit` preserva o comportamento
  antigo sem backfill.
- `035_checklist_polls_items`: `checklist_daily_polls.poll_items JSON NULL`
  guarda as metas realmente enviadas em cada enquete. `NULL` = enquete anterior
  a esta migration, quando todas as metas do checklist entravam.

### Regra (backend e frontend)

`backend/src/services/checklistRecurrence.ts` e `src/utils/checklistDias.ts`
implementam a mesma regra pura:

- `inherit` → dias do checklist (`recurrence_type`/`recurrence_days`).
- `daily` → todos os dias; `weekdays` → seg–sex; `custom` → `recurrence_days`
  (exige ao menos um dia no editor/API; sem dias válidos cai em todos os dias,
  como o comportamento histórico).
- `MINIMO_ITENS_ENQUETE = 2`: um dia só vira dia de enquete quando tem 2+ metas
  ativas.
- `MINIMO_ITENS_ENVIO = 1` + `modoDeEnvio`: 0 = nada, 1 = mensagem de texto,
  2+ = enquete. Com uma meta só o WhatsApp não aceita enquete (mínimo 2 opções).

### Envio

`sendDailyPoll` carrega as metas e filtra pelas ativas no dia de São Paulo.
Sem nenhuma, registra `ignorado` e não envia; `EnqueteIndisponivelError` faz o
"Enviar agora" responder 409. Com exatamente **uma**, envia uma mensagem de
texto ("Hoje a rotina tem só 1 meta… marque pelo app ou responda `/marcar`") e
cria o registro do dia com `waha_poll_id` nulo, `total_count = 1` e `poll_items`
com essa meta — o dia continua aparecendo na Home, em `/hoje`, em `/marcar`,
no ranking e no heatmap. Com 2+, envia a enquete e grava `poll_items` com a
lista exata das opções.

### Leitura do histórico

Ranking, sequência, heatmap, `/hoje`, `/marcar`, voto de webhook e resumo semanal
usam `poll_items` como universo do dia (`NULL` = todas as metas). O heatmap
ganhou o estado `not_scheduled`, distinto de "sem envio" e "não marcado".

### API e UI

- `GET /api/checklists/dashboard` devolve `todayInfo`
  (`count`, `canSend`, `reason` = `ok`/`texto`/`nenhum_item`, `items`).
- `GET /api/checklists/stats` devolve `week_expected`/`month_expected` (dias com
  algum envio na janela, limitados à criação do checklist).
- Home e Lista explicam o dia: sem meta ativa, não haverá envio; com uma meta,
  avisam que ela chega por mensagem e pode ser marcada no app ou com `/marcar`.
- O editor mostra a frequência inline por meta (Padrão do checklist / Todos os
  dias / Dias úteis / Personalizado + dias) e uma prévia da semana com três
  estados: sem envio (0), mensagem (1) e enquete (2+).
- Card mostra os dias próprios de cada meta e os denominadores reais de
  semana/mês.

## Testes

- `backend/src/services/__tests__/checklistRecorrencia.test.ts`
- `backend/src/services/__tests__/checklistStats.test.ts`
- `src/utils/__tests__/checklistDias.test.ts`
- `src/components/checklist/analise/__tests__/checklistHeatmap.test.ts`

`npm test` (front, 199 testes) e `cd backend && npm test` (29 suítes) passam;
`npm run build` no front e `tsc --noEmit` no backend também.

## Limitações conhecidas

- A ligação entre voto e meta continua sendo pelo **texto** da meta: renomear
  uma meta deixa o histórico anterior sob o nome antigo.
- Mudar os dias de uma meta vale para a configuração atual; os dias já
  registrados em `poll_items` não são recalculados.
