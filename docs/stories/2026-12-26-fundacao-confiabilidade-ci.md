# Fundação: confiabilidade dos envios, testes com MySQL e CI

**Data:** 2026-12-26
**Status:** Concluído

## Contexto

O roadmap pedia fechar os riscos de confiabilidade, segurança e testes antes de abrir domínios novos: falha de envio não era refeita, o tick atendia um usuário por vez, a queda da sessão do WhatsApp passava em silêncio, o handler 500 devolvia detalhe interno e nenhum teste tocava rota, migration ou banco.

## Objetivo

Nenhuma mensagem que comprovadamente não saiu fica perdida, a queda do WhatsApp aparece, e cada push roda testes de verdade.

## Solução

- **Reenvio:** falha certa (mesma regra de `isDeliveryRuledOut`) entra em `message_retries` e é refeita em 5, 15, 45 e 120 min, no mesmo dia. Falha ambígua continua sem reenvio, para não duplicar, e fica marcada na trava para inspeção.
- **Tick:** usuários em paralelo com teto (`TICK_CONCORRENCIA`, 4); a duração fica em `scheduler_ticks.duration_ms`. Um tick por minuto cuida de reenvios, sessão e cota.
- **Sessão do WAHA:** estado e hora da mudança em `system_state`. Fora por 5 min: aviso fixo em Configurações, registro no log do admin e POST em `ALERTA_WEBHOOK_URL` (opcional).
- **Segurança:** erro interno não sai na resposta; 300 req/min por usuário; Zod na porta de contas, gastos e ativos.
- **Observabilidade:** log em JSON por linha em produção; aba Admin › Saúde; aviso aos admins em 80% e 100% da cota da brapi e do CoinGecko.
- **Testes:** `npm run test:integracao` sobe migrations e rotas num banco temporário com WAHA falso. CI no GitHub Actions com frontend, backend e integração.
- **Limpeza:** `pending-migrations/` removida, `dist/index.html` fora do índice, `npm ci` no Dockerfile da raiz.
- **Corrigido no caminho:** conta de uma vez só nascia sem vencimento (a data virava texto de `Date`) e só ganhava um no tick da meia-noite, sem lembrete no próprio dia.

## Fora do escopo

Separar as rotas grandes em repositórios por tabela: mexe em mais de cem consultas sem mudar nada para quem usa, e agora há teste de rota para fazer isso com segurança depois.

## Checklist

- [x] Migration `045_reenvio_e_monitor`, idempotente e testada do banco vazio.
- [x] Reenvio, monitor, tick paralelo, limite por usuário, Zod e log.
- [x] Painel de saúde, aviso em Configurações e "Nova tentativa às" em Notificações.
- [x] Testes unitários e de integração.

## Arquivos

- `backend/src/app.ts`, `index.ts`, `scheduler.ts`, `dispatcher.ts`, `migrate.ts`
- `backend/src/services/` — `filaReenvio.ts`, `reenvio.ts`, `wahaMonitor.ts`, `cotaApi.ts`, `cotaApiStore.ts`, `concorrencia.ts`, `logger.ts`, `erroPublico.ts`, `validacao.ts`
- `backend/src/middleware/` — `limiteGeral.ts`, `requestLog.ts`
- `backend/src/__integracao__/`, `.github/workflows/ci.yml`, `docs/testes-integracao.md`
- `src/pages/admin/AdminSaude.tsx`, `src/components/whatsapp/WhatsappDesconectadoAviso.tsx`
