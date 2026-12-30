# União do backlog com a versão no ar

## Contexto

O backlog foi desenvolvido numa branch que partiu de uma `master` antiga. Enquanto isso, a `master` do GitHub recebeu seis das mesmas funções, com tabelas diferentes, e elas foram para produção.

## Decisão

Nas funções repetidas vale o que está no ar (tabelas, dados e endereços), com os extras da branch por cima. O resto das duas versões entra inteiro.

| Função | Base (no ar) | Extras da branch |
| --- | --- | --- |
| `/desfazer` | `whatsapp_last_actions` | várias ações da mesma mensagem voltam juntas |
| Notas | `notes`, Checklists › Notas | Diário por dia em `/diario` |
| Lembretes | `reminders`, `/checklists/lembretes` | frase sem barra, mais de um dia da semana, edição, reenvio |
| Limite por categoria | `category_budgets.monthly_limit` | Metas e Planejamento, situação ao anotar o gasto |
| Conta fora do normal | média de 6 pagamentos com valor real | percentual configurável, selo no Histórico |
| App instalável | `/manifest.json` e ícones | abre sem rede |

As migrations da branch passaram de 038–045 para 045–052, depois das que já rodaram em produção.

## Validação

- [x] Testes de unidade do backend e do frontend, typecheck e build de produção
- [x] Integração com MySQL real, também com o dia do servidor já virado
- [x] Banco criado pela versão no ar e atualizado fica com o mesmo schema de um banco novo
- [x] Todas as telas abertas com conta cheia e vazia, sem erro
- [ ] Migrations sobre uma cópia dos dados de produção
