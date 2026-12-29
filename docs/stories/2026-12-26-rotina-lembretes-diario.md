# Lembretes livres, diário e checklist com mais de um horário

**Data:** 2026-12-26
**Status:** Concluída

## Contexto

O roadmap pedia lembretes por linguagem natural no WhatsApp, horário por item do checklist com enquetes separadas, diário via `/nota` com linha do tempo e meta semanal por item.

## Objetivo

Cobrir a rotina que não é conta nem gasto, usando o WhatsApp como entrada.

## Solução

- **Lembretes** (`/lembretes`): "me lembra de ligar pro dentista amanhã às 9h", `/lembrar`, `/lembretes` ou o formulário no app. Uma vez, dias da semana ou todo mês. Saem no tick de minuto.
- **Diário** (`/diario`): `/nota` ou o formulário. A linha do tempo junta por dia as notas, os checklists, os gastos e as contas pagas.
- **Horário por meta**: cada horário vira uma enquete. O dia continua sendo um registro só, então ranking, sequência, mapa de calor e resumo não mudaram.
- **Meta semanal por meta** ("3x por semana"): progresso na Home, na lista, no ranking e no resumo semanal.

## Decisões

- O texto é lido por regras, sem modelo de linguagem: funciona sem chave de API e tem resultado previsível. Sem hora na frase, vale 09:00.
- Sem barra, só frases que começam pedindo um lembrete têm resposta; conversa comum continua ignorada.
- Lembrete recorrente parado por uma queda sai uma vez, com aviso de atraso, e não uma vez por dia perdido.
- O texto de lembretes e notas não vai para o log de atividade (`ContextoEnvio.privado`).
- Cada meta sai uma vez por dia. Marcar antes da hora adianta a meta: a enquete dela sai sem ela.
- "Enviar agora" manda o que já deveria ter saído ou, se nada venceu, o próximo horário. Reenviar (botão de atualizar) manda tudo de hoje de novo.
- A semana da meta vai de domingo a sábado, como o mapa de calor. No resumo semanal, valem os 7 dias fechados.
- Se a semana ainda não fechou, não bater a meta não quebra a sequência de semanas.

## Checklist

- [x] Migration `041_rotina`
- [x] Leitura de data e hora com testes
- [x] Envio com trava, reenvio e `/desfazer`
- [x] Voto por enquete, inclusive nas enviadas antes desta versão
- [x] Testes unitários e de integração
- [x] Telas conferidas a 375px e no desktop

## Arquivos

- `backend/src/services/{lembreteTexto,lembretes,diario,checklistDia,metaSemanal,checklistRecurrence,checklistDispatcher}.ts`
- `backend/src/routes/{lembretes,diario,checklists,webhooks}.ts`
- `src/pages/rotina/`, `src/components/rotina/`, `src/pages/checklists/ChecklistsLista.tsx`, `src/pages/Home.tsx`
