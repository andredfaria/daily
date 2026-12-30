# Rotina — Melhorias e Futuras Features

Atualizado em 2026-12-28.

O backlog detalhado de funcionalidades, com 20 itens por tamanho, está em [BACKLOG.md](BACKLOG.md).

Esta revisão confere as propostas abaixo contra o código existente em 2026-12-28.
Use **Feito** para entrega completa, **Parcial** quando falta parte do escopo, e
**Pendente** quando não foi encontrado código correspondente. A etiqueta descreve
o estado observado; não altera prioridade nem cria requisito novo.

O Rotina cobre contas, gastos, planejamento, ativos, checklists, lembretes e diário, com o WhatsApp como canal principal. As propostas de 2026-10-04 foram entregues em 2026-12-26; restam a divisão das rotas grandes e a camada de repositórios (2.5), deixadas para depois por não mudarem nada para quem usa.

## 1. Estado atual

| Domínio | O que já existe |
| --- | --- |
| Contas | Recorrências, parcelas, fixa e variável, lembretes, pagamento pelo app e por `/paguei`, histórico, fechamento do mês, aviso de variação e contas compartilhadas. |
| Gastos | App, `/gasto`, atalho do iPhone, foto de cupom e importação de extrato; categorias padrão e próprias; compras com link; limites do mês e por categoria; metas de fim de semana e por período. |
| Planejamento | Receitas e saldo do mês, metas de economia e assinaturas. |
| Ativos | Ações, FIIs e cripto (brapi + CoinGecko) com compras e vendas, renda fixa, proventos, alertas de alvo e stop, evolução do patrimônio, comparativo com CDI e IBOV, meta de alocação e relatório de IR. |
| Checklists | Enquete no WhatsApp, `/marcar`, dias, horário e meta semanal por item, histórico, ranking com sequência e pausa por inatividade. |
| Rotina | Lembretes livres e diário. |
| Plataforma | Código por WhatsApp e sessão em cookie, assistente em linguagem natural, app instalável, backup, troca de número e exclusão de conta, resumos, reenvio de falhas, monitor da sessão do WhatsApp e painel de saúde. |

Testes: 42 arquivos de unidade no backend e 29 no frontend, mais a integração com MySQL de verdade (rotas, migrations, tick e webhook, com WAHA e API do Claude falsos). O CI está em `.github/workflows/ci.yml` e ainda não rodou no GitHub.

## 2. Melhorias técnicas

### 2.1 Confiabilidade

- **[Feito] Tick perdido do scheduler.** `scheduler_ticks` reserva o tick de cada hora e `initScheduler()` recupera no boot o tick da hora corrente. A implementação está em `backend/src/scheduler.ts` e `services/schedulerTick.ts`.
- **[Feito em 2026-12-26] Tick sequencial por usuário.** Usuários em paralelo com teto (`TICK_CONCORRENCIA`) e duração registrada em `scheduler_ticks`.
- **[Feito em 2026-12-26] Fila de reenvio para falhas certas.** Falha certa entra em `message_retries` e é refeita em 5, 15, 45 e 120 min; a ambígua segue sem reenvio.
- **[Feito em 2026-12-26] Monitor de sessão do WAHA.** Conferido a cada minuto; fora por 5 min gera aviso em Configurações, registro no log do admin e POST opcional em `ALERTA_WEBHOOK_URL`.

### 2.2 Segurança

- **[Feito em 2026-12-26] Vazamento de mensagem de erro.** Erro interno não sai mais na resposta; só frases escritas para o usuário.
- **[Feito em 2026-12-26] Rate limit global.** 300 requisições por minuto por usuário nas rotas autenticadas.
- **[Feito em 2026-12-26] Validação de entrada com schema.** Zod na entrada de contas, gastos, ativos e planejamento.
- **[Feito, com implementação diferente] Revogação de sessão.** O JWT legado foi substituído por sessões armazenadas no servidor. Há logout por dispositivo e revogação dos outros dispositivos em `backend/src/routes/auth.ts`; não usa `token_version`.

### 2.3 Testes e CI

- **[Feito em 2026-12-26] Testes de rota com banco real.** `npm run test:integracao` no backend (ver `docs/testes-integracao.md`).
- **[Feito em 2026-12-26] Teste das migrations.** Banco vazio, reexecução e chaves estrangeiras cobertos na integração.
- **[Feito em 2026-12-26] CI no GitHub Actions.** `.github/workflows/ci.yml` com frontend, backend e integração. Ainda não rodou no GitHub.

### 2.4 Observabilidade

- **[Feito em 2026-12-26] Log estruturado.** JSON por linha em produção.
- **[Feito em 2026-12-26] Painel de saúde dos envios.** Admin › Saúde.
- **[Feito em 2026-12-26] Alerta de cota da brapi/CoinGecko.** Aviso aos admins em 80% e 100%.

### 2.5 Dívida técnica

- **[Feito em 2026-12-26] `backend/src/pending-migrations/`.** Pasta removida.
- **[Pendente] Rotas grandes.** `routes/checklists.ts` (787 linhas) e `routes/assets.ts` (450) ainda concentram SQL, regra e resposta.
- **[Pendente] Consultas diretas nas rotas.** Há 138 ocorrências de `pool.query` em `backend/src/routes`. As funcionalidades novas já nasceram com o SQL em `services/*Store.ts`; falta levar as rotas antigas para o mesmo formato.
- **[Feito] Dockerfiles com instalação reprodutível.** Tanto `backend/Dockerfile` quanto o Dockerfile raiz usam `npm ci`.
- **[Feito em 2026-12-26] `dist/index.html` versionado.** Fora do índice do Git.

## 3. Melhorias de UX nas funcionalidades existentes

- **[Feito] Home como painel do dia.** A Home lista vencimentos de hoje/amanhã e alertas de ativos, mostra o checklist de hoje com marcação direta dos itens, permite enviar o checklist quando ainda não houve poll, e compara gastos do mês com o limite configurado.
- **[Feito em 2026-12-26] Gastos.** Excluir é imediato, com Desfazer por 8 segundos.
- **[Feito] Marcar conta como paga.** Voltou na migration 027, com histórico próprio na 028, pelo app e por `/paguei`.
- **[Feito] Ativos.** Análise tem gráfico de evolução baseado em `asset_snapshots`; preço médio pode ser editado no formulário da carteira.
- **[Feito em 2026-12-26] Checklists.** Sequência no ranking e nos itens de hoje; meta semanal por item na Home, na lista e no resumo semanal.
- **[Feito em 2026-12-26] WhatsApp.** `/gasto` mostra total e limite da categoria; `/desfazer` reverte o último `/gasto`, `/marcar` ou `/paguei`.
- **[Feito em 2026-12-26] PWA.** Instalável, abre sem rede e avisa quando está offline. Dados financeiros não ficam em cache.
- **[Feito em 2026-12-28] Acessibilidade.** Contraste, foco, toque, títulos e ícones conferidos em todas as telas contra `design-system/rotina/MASTER.md`; ver `docs/stories/2026-12-28-acessibilidade.md`.

## 4. Futuras features

### Finanças

- **[Feito em 2026-12-26] Importação de extrato (OFX/CSV).** Gastos › Importar extrato, com prévia, categoria sugerida e desfazer.
- **[Feito em 2026-12-26] Metas de economia.** Planejamento › Economias.
- **[Feito em 2026-12-26] Receitas.** Planejamento › Saldo.
- **[Feito em 2026-12-26] Orçamento por categoria.** Gastos › Metas, com aviso no WhatsApp em 80% e 100%.
- **[Feito em 2026-12-26] Detecção de assinaturas.** Planejamento › Assinaturas.
- **[Feito em 2026-12-26] Gasto por foto.** Foto de cupom ou comprovante no WhatsApp, com o assistente ligado.

### Investimentos

- **[Feito em 2026-12-26] Proventos.** Ativos › Proventos e retorno total por ativo. Lançamento manual: o plano gratuito da brapi não traz dividendos.
- **[Feito em 2026-12-26] Renda fixa.** Ativos › Renda fixa, com valor de hoje, IR e IOF.
- **[Feito em 2026-12-26] Rebalanceamento.** Meta por classe e divisão do próximo aporte em Ativos › Análise.
- **[Feito em 2026-12-26] Relatório de IR.** Ativos › Imposto, com CSV.

### Rotina e hábitos

- **[Feito em 2026-12-26] Lembretes livres.** "me lembra de…" ou `/lembrar` no WhatsApp e página Lembretes.
- **[Feito em 2026-12-26] Horário por item de checklist.** Uma enquete por horário, no mesmo registro do dia.
- **[Feito em 2026-12-26] Diário rápido.** `/nota` e página Diário, com a linha do tempo.

### Plataforma

- **[Feito em 2026-12-26] Contas compartilhadas** por casal ou família, com convite por link em Configurações.
- **[Feito em 2026-12-26] Assistente em linguagem natural** no WhatsApp, ligado por pessoa em Configurações. Precisa de `ANTHROPIC_API_KEY`; falta testar com a API de verdade.
- **[Feito em 2026-12-26] Exportação e backup.** Configurações › Seus dados: tudo em JSON e planilhas em CSV.
- **[Feito em 2026-12-26] Exclusão de conta** pelo app, em Configurações › Seus dados.

## 5. Priorização

Impacto e esforço estimados de 1 a 3; a ordem favorece o que reduz risco antes do que adiciona tela.

| # | Item | Tipo | Impacto | Esforço | Estado |
| --- | --- | --- | --- | --- | --- |
| 1 | CI com `tsc` + testes | Técnica | 3 | 1 | Feito em 2026-12-26 |
| 2 | Recuperar tick perdido do scheduler | Técnica | 3 | 1 | Feito |
| 3 | Monitor de sessão do WAHA | Técnica | 3 | 2 | Feito em 2026-12-26 |
| 4 | Esconder `err.message` em produção | Segurança | 2 | 1 | Feito em 2026-12-26 |
| 5 | Limpeza da dívida (pending-migrations, `npm ci`, `dist/`) | Técnica | 1 | 1 | Feito em 2026-12-26 |
| 6 | Orçamento por categoria + alerta | Feature | 3 | 2 | Feito em 2026-12-26 |
| 7 | Home como painel do dia | UX | 3 | 2 | Feito |
| 8 | Testes de rota com MySQL | Técnica | 3 | 3 | Feito em 2026-12-26 |
| 9 | Importação de extrato OFX/CSV | Feature | 3 | 3 | Feito em 2026-12-26 |
| 10 | Proventos e renda fixa | Feature | 2 | 3 | Feito em 2026-12-26 |
| 11 | Assistente em linguagem natural | Feature | 2 | 3 | Feito em 2026-12-26 |
| 12 | Contas compartilhadas | Feature | 2 | 3 | Feito em 2026-12-26 |

As quatro ondas sugeridas em 2026-10-04 (fundação, controle do mês, base de testes e dados, expansão) estão concluídas.

## Perguntas em aberto

- Quantos usuários ativos o sistema tem hoje? O tick já atende vários ao mesmo tempo (`TICK_CONCORRENCIA`, 4 por padrão); com mais gente, vale medir a duração em Admin › Saúde antes de subir o número.
