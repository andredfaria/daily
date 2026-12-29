# TODO / Registro de Desenvolvimento — Rotina

> Consolida o que foi entregue a partir das specs/plans que existiam em
> `docs/superpowers/` (agora removido, conteúdo consumido) e o que permanece pendente.
> Última atualização: 2026-12-28.

## ✅ Concluído nesta rodada (2026-12-26)

Backlog de `docs/MELHORIAS-E-ROADMAP.md`. Cada bloco tem a própria story em `docs/stories/2026-12-26-*.md`.

### Fundação
- [x] Reenvio de falhas certas, tick paralelo com teto, monitor da sessão do WhatsApp e alerta de cota das cotações.
- [x] Erro interno fora da resposta, limite de requisições por usuário, Zod na entrada, log em JSON e Admin › Saúde.
- [x] Testes de integração com MySQL e WAHA falso, e CI no GitHub Actions.

### Controle do mês
- [x] Limite por categoria com aviso em 80% e 100%, receitas e saldo do mês, metas de economia e assinaturas (Planejamento).
- [x] F3 — aviso quando a conta foge da média dos últimos pagamentos.
- [x] `/desfazer`, total da categoria no `/gasto` e Desfazer ao excluir gasto no app.
- [x] Importação de extrato OFX/CSV com prévia, categoria sugerida, sem duplicar o que já foi anotado e desfazer do lote.

### Rotina
- [x] Lembretes livres por frase no WhatsApp ("me lembra de…", `/lembrar`, `/lembretes`) e no app.
- [x] Diário com `/nota` e linha do tempo por dia.
- [x] Horário próprio por meta do checklist (uma enquete por horário) e meta por semana.

### Investimentos
- [x] Compras e vendas por ativo, de onde saem a quantidade e o preço médio.
- [x] Proventos e retorno total; renda fixa com valor de hoje, IR e IOF.
- [x] Meta de alocação com sugestão para o próximo aporte.
- [x] Relatório para o imposto de renda, na tela e em CSV.

### Plataforma
- [x] Sessão em cookie `HttpOnly`, no lugar do token no `localStorage`.
- [x] App instalável (PWA) que abre sem rede.
- [x] Backup completo em JSON e planilhas em CSV.
- [x] Troca de número com código e boas-vindas novas em `/bem-vindo`.
- [x] Exclusão da própria conta.
- [x] Contas compartilhadas com casal ou família, com convite por link.

### Assistente
- [x] Mensagem sem barra e foto de cupom no WhatsApp, para quem ligar em Configurações. Precisa de `ANTHROPIC_API_KEY` no servidor.

### Acessibilidade
- [x] Todas as telas conferidas contra `design-system/rotina/MASTER.md`: títulos, foco, toque, contraste e ícones.
- [x] `0` solto no card da conta inativa e nas formas de pagamento secundárias corrigido.
- [x] Vencimento aparecia um dia antes na Home e nas Notificações com o servidor em UTC; corrigido na origem.
- [x] Depois das 21h o servidor já estava no dia seguinte: conta semanal para amanhã pulava uma semana, e a análise trocava de mês no último dia. Tudo passa pelo dia de São Paulo.
- [x] Prévia do lembrete igual à mensagem enviada, e antecedência de Configurações valendo para conta nova.
- [x] Guia `/como-usar`, `FUNCIONALIDADES.md` e roadmap atualizados.

---

## ✅ Concluído nesta rodada (2026-12-15)

### Dias por meta no checklist
- [x] Cada meta tem os próprios dias (`inherit` = padrão do checklist, `daily`, `weekdays`, `custom`); dias próprios podem estender além do padrão (migration `034_checklist_items_recurrence`).
- [x] Enquete só sai com 2 ou mais metas ativas no dia (`MINIMO_ITENS_ENQUETE`); com 0 não envia e a API (`todayInfo`) explica o motivo na Home e na Lista ("Enviar agora" responde 409), e com **1 meta** o dia vai por mensagem de texto com `/marcar` (registro do dia criado igual, sem enquete falsa).
- [x] `checklist_daily_polls.poll_items` (migration `035`) guarda as metas realmente enviadas; ranking, sequência, heatmap, `/hoje`, `/marcar`, votos e resumo semanal passam a usar esse denominador (dia fora da enquete não conta como falha).
- [x] Heatmap ganhou o estado `not_scheduled`; card e análise usam `week_expected`/`month_expected` (dias com algum envio) em vez de `/7` e `/30` fixos.
- [x] Editor de checklist com frequência inline por meta (Todo dia / Dias úteis / Personalizado + dias) e prévia da semana mostrando dias com mensagem e dias sem envio.
- [x] Story: `docs/stories/2026-12-15-dias-por-meta-checklist.md`.

---

## ✅ Concluído nesta rodada (2026-10-04)

### Resumo semanal no WhatsApp
- [x] Checklists mostram a frequência individual de cada item marcado (ex.: `Academia: 5/7 dias`), em vez de dias completos e percentual geral.
- [x] Resumo inclui o total e a quantidade de gastos avulsos dos sete dias fechados antes do envio.
- [x] Story: `docs/stories/2026-10-04-resumo-semanal.md`.

---

## ✅ Concluído nesta rodada (2026-05-30)

### Bugs críticos de runtime (resíduo da remoção de pagamento)
A migração `010` removeu a coluna `bill_occurrences.status`, mas dois pontos ainda a
consultavam — quebrava o envio de notificações em runtime:

- [x] **`notificationMaterializer.ts`** — removido `AND o.status = 'pending'` da query de
  materialização. Sem pagamento, toda ocorrência no período é candidata a lembrete.
  *(commit `fix(materializer)`)*
- [x] **`dispatcher.ts`** — removido `o.status AS occurrence_status` do SELECT e o bloco que
  pulava ocorrências `paid`/`cancelled`. *(commit `fix(dispatcher)`)*

### S10 — Criptografia de `pix_key` em repouso (AES-256-GCM)
- [x] Serviço `backend/src/services/pixCrypto.ts` (`encryptPix` / `decryptPix` /
  `backfillPixEncryption`), formato `enc:v1:<iv>:<tag>:<ct>`, chave derivada de
  `PIX_ENCRYPTION_KEY` via scrypt.
- [x] `bills.ts` cifra no POST/PATCH e decifra em todas as leituras do dono.
- [x] `dispatcher.ts` e `notifications.ts` decifram antes de usar/retornar.
- [x] Backfill idempotente no boot (`index.ts`) cifra chaves legadas em plaintext.
- [x] Nova env `PIX_ENCRYPTION_KEY` documentada em `.env.example` e `CLAUDE.md`.
  **Obrigatória em produção**; em dev, sem chave, mantém plaintext com aviso.

### F10 — Onboarding guiado de primeiro acesso
- [x] `PATCH /users/me` aceita `onboarding_completed`; campo adicionado ao tipo `User`.
  (a migração `009` que cria a coluna já existia e está registrada no `migrate.ts`.)
- [x] `AuthContext` passa a expor `refreshUser()`.
- [x] Página `src/pages/Onboarding.tsx` — 3 passos: cadastrar 1ª conta → conferir status do
  WhatsApp → enviar mensagem de teste.
- [x] `ProtectedRoute` (em `App.tsx`) redireciona para `/onboarding` enquanto não concluído,
  sem loop (checa `location.pathname`). Opção de pular em qualquer etapa.
- [x] Novo cliente `src/api/waha.ts` (`getStatus`, `sendTest`).

### Verificação
- [x] Backend: `tsc --noEmit` sem erros.
- [x] Frontend: `tsc` + `vite build` sem erros.

---

## ✅ Já entregue em rodadas anteriores (contexto)

Confirmado no histórico do git e no código atual:

- **Visibilidade Financeira** — `financialAnalytics.ts`, endpoints
  `/api/analytics/by-category` e `/projection`, página `Analise.tsx` (donut + projeção,
  recharts), sumário mensal no WhatsApp + conserto do resumo semanal e do alerta de
  orçamento, migração `011` (`monthly_summary_enabled`).
- **Remoção da feature de pagamento** — migração `010`, limpeza de endpoints, tipos, API e
  UI (Dashboard, Histórico, StatusBadge).
- **Auditoria de segurança** — S1 (dispatch escopado por usuário), S2 (HMAC exigido em
  prod), S3 (ownership em payment_methods), S4 (OTP via `crypto.randomInt`), S5 (CSP no
  nginx), S6 (service account restrito por path), S7/S8/S9 (health sem versão, CORS, rate
  limiting no webhook). **S10 fechado nesta rodada.**
- **Bugs B1–B8** da auditoria — status real do WAHA, timezone São Paulo, validação de
  limit/offset, validação de POST /bills, validação de timezone, geração de ocorrências
  aguardada, `updated_at` de checklist, claim atômico de notificações.
- **WAHA scheduler, poll/webhook, normalização de telefone, redesign de notificações,
  correção de voto em poll, múltiplos checklists, recorrências, export CSV.**

---

## ⏳ Pendente / próximos passos

- [x] **S5 — sessão em cookie `HttpOnly`.** Feito em 2026-12-26: cookie `rotina_sessao`, com
  cabeçalho `X-Rotina` nas escritas. O token saiu do `localStorage`.
- [x] **Onboarding — número alternativo.** Feito em 2026-12-26: "Trocar" nas boas-vindas e em
  Configurações, com código enviado ao número novo.
- [ ] **Assistente com a API de verdade.** Os testes usam uma API falsa. Falta conferir com frases e
  cupons reais (cada mensagem é paga).
