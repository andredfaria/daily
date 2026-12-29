# Rotina — Documento de Funcionalidades

> Versão 2.0 · Dezembro de 2026
> O que o sistema faz hoje, por assunto: o que a pessoa vê, o que acontece no backend e onde está o código. As regras de implementação ficam no `CLAUDE.md`; o histórico de cada entrega, em `docs/stories/`.

## Índice

1. [Acesso e conta](#1-acesso-e-conta)
2. [Contas a pagar](#2-contas-a-pagar)
3. [Contas compartilhadas](#3-contas-compartilhadas)
4. [Gastos do dia a dia](#4-gastos-do-dia-a-dia)
5. [Planejamento](#5-planejamento)
6. [Ativos](#6-ativos)
7. [Checklists](#7-checklists)
8. [Lembretes e diário](#8-lembretes-e-diário)
9. [WhatsApp](#9-whatsapp)
10. [Home, notificações e ajuda](#10-home-notificações-e-ajuda)
11. [Administração](#11-administração)
12. [Integrações externas](#12-integrações-externas)

---

## 1. Acesso e conta

- **Entrar:** a pessoa digita o número, recebe um código no WhatsApp e entra. Não há senha. A sessão fica num cookie que o navegador guarda e o JavaScript não lê; vale 90 dias a partir do último uso.
- **Boas-vindas** (`/bem-vindo`): confere o número, manda uma mensagem de teste e cadastra a primeira conta. Dá para pular.
- **Trocar número:** o código vai para o número novo, e o antigo recebe um aviso.
- **Dispositivos conectados:** lista as sessões abertas e desconecta uma ou todas as outras.
- **Seus dados:** baixa tudo em JSON ou cada assunto em planilha (CSV), e apaga a conta (com confirmação digitada; admin não se apaga por aqui).
- **Instalar o app:** o Rotina vai para a tela de início e abre sem rede. Nenhum dado fica guardado no aparelho: sem conexão, ele avisa.

**Onde:** `/login`, `/bem-vindo` e `/configuracoes` · `/api/auth`, `/api/users` · `services/{sessionToken,cookieSessao,otp,trocaDeNumero,exportacao,apagarConta}.ts`, `src/sw.js`

## 2. Contas a pagar

- **Cadastro:** nome, categoria, valor, recorrência (mensal, semanal, quinzenal, trimestral, semestral, anual ou avulsa), antecedência do lembrete e formas de pagamento (PIX ou boleto, uma delas principal). A chave PIX é cifrada no banco.
- **Fixa ou variável:** na variável, o valor cadastrado é estimativa e o valor real de cada mês é informado no card.
- **Parcelada:** de 2 a 60 parcelas; a conta se desativa quando todas estão pagas.
- **Vencimentos:** o backend mantém 12 meses à frente, criando só as datas que faltam. Conta desativada não gera vencimento nem lembrete.
- **Lembrete:** sai alguns dias antes e no dia do vencimento, no horário escolhido em Configurações, com os dados de pagamento. Conta paga não é lembrada.
- **Pagamento:** pelo card da conta ou com `/paguei`. Fica registrado com nome, categoria e valor daquele momento, mesmo que a conta mude ou seja apagada depois. Dá para corrigir o valor ou desfazer.
- **Aviso de variação:** ao pagar, compara o valor com a média dos últimos pagamentos e avisa quando passa do percentual definido (20% por padrão).
- **Análise e histórico:** total por categoria, fechamento do mês, projeção, tendência e a lista mês a mês do que foi pago e do que falta. O histórico sai em CSV.

**Onde:** `/contas/lista`, `/contas/analise`, `/contas/historico`, `/contas/nova` · `/api/bills`, `/api/occurrences`, `/api/analytics` · `services/{occurrenceGenerator,contaParcelada,billPayment,variacaoConta,fechamentoContas,financialAnalytics}.ts`

## 3. Contas compartilhadas

- **Convite por link**, de uso único e válido por 7 dias. Cada pessoa participa de um grupo por vez, de até 10 pessoas.
- **Compartilhar é conta por conta**, e só por quem cadastrou. Gastos, ativos e checklists continuam individuais.
- **Todos do grupo** veem a conta, recebem o próprio lembrete no próprio horário e podem pagar. Editar e excluir é de quem cadastrou; corrigir ou desfazer um pagamento é de quem pagou ou de quem cadastrou.
- **Nos totais,** a conta paga entra para quem pagou; em aberto, para quem cadastrou.
- Sair do grupo leva as próprias contas embora. O grupo acaba quando sobra uma pessoa.

**Onde:** cartão em `/configuracoes`, `/convite/:codigo` · `/api/grupo` · `services/{grupoStore,contaVisivel}.ts`

## 4. Gastos do dia a dia

- **Anotar:** no app, com `/gasto`, pelo atalho do iPhone, por foto de cupom ou importando o extrato. Sem categoria informada, ela é deduzida do nome.
- **Categorias:** 11 padrão, que podem ser renomeadas e ocultadas, mais as criadas pela pessoa. Valem para gastos e contas.
- **Compras:** gasto com link do produto e observações, numa aba própria.
- **Ver:** total e comparação com o mês anterior por categoria, gráfico por dia ou acumulado, e filtro por período de até 366 dias.
- **Metas e limites:** limite do mês, limite por categoria, meta de fim de semana (dias à escolha) e meta por período. "Metas agora" resume o que está valendo hoje.
- **Excluir** é imediato, com Desfazer por 8 segundos.
- **Importar extrato:** lê OFX e CSV, mostra uma prévia e grava só o que ficar marcado. O que parece já anotado, pagamento de conta ou fatura e aplicação vem desmarcado, com o motivo. O mesmo lançamento não entra duas vezes, e o lote pode ser desfeito.

**Onde:** `/gastos/dia-a-dia`, `/gastos/compras`, `/gastos/metas`, `/gastos/importar` · `/api/expenses`, `/api/expense-goals`, `/api/planejamento/orcamentos`, `/api/atalho` · `services/{expenseCategories,expenseGoals,orcamentoCategoria,extrato,importacaoExtrato,atalhoIphone}.ts`

## 5. Planejamento

- **Saldo:** receitas menos contas (pagas e em aberto) menos gastos, mês a mês. A receita mensal vale até ser encerrada; mudar o valor não altera os meses passados.
- **Economias:** meta com valor e prazo, depósitos e retiradas, e quanto falta guardar por mês. O guardado é só informação: não sai do saldo.
- **Assinaturas:** encontra gastos que se repetem com o mesmo nome e valor parecido, junta as contas da categoria Assinaturas e mostra o custo por ano. O que não for assinatura sai da lista.

**Onde:** `/planejamento/saldo`, `/planejamento/economias`, `/planejamento/assinaturas` · `/api/planejamento` · `services/{receitas,economias,assinaturas,planejamentoStore}.ts`

## 6. Ativos

- **Carteira:** ações, FIIs e criptomoedas com cotação. A quantidade e o preço médio saem das compras e vendas registradas em cada ativo. Venda acima do que havia na data é recusada.
- **Alvo e stop:** conferidos uma vez por dia, no horário escolhido. O aviso sai uma vez e pausa até ser reativado.
- **Renda fixa:** CDB, LCI, LCA, Tesouro e outros, em % do CDI, prefixado, IPCA mais taxa ou Selic mais taxa. Mostra o valor de hoje, o IR, o IOF e o líquido, e aceita resgate parcial.
- **Proventos:** dividendos, JCP e rendimentos, digitados à mão, por mês e por ativo.
- **Análise:** evolução do patrimônio, comparação com CDI e Ibovespa descontando aportes, resultado e retorno total por ativo, alocação e sugestão de onde pôr o próximo aporte para chegar na meta.
- **Imposto:** vendas mês a mês com isenção e prejuízo acumulado, bens e direitos, renda fixa e proventos do ano, com CSV. É estimativa.

**Onde:** `/ativos/carteira`, `/ativos/renda-fixa`, `/ativos/proventos`, `/ativos/analise`, `/ativos/imposto` · `/api/assets`, `/api/investimentos` · `services/{quotes,operacoes,rendaFixa,indices,relatorioIr,benchmarkMath,assetQuoteSync,assetAlertService}.ts`

## 7. Checklists

- **Lista de metas** enviada como enquete no WhatsApp, nos dias e no horário escolhidos. Com uma meta só no dia, vai por texto, porque a enquete exige duas opções; sem nenhuma, não há envio.
- **Cada meta** pode ter os próprios dias, um horário só dela e quantas vezes por semana deve ser cumprida. Com horários diferentes sai uma enquete por horário, no mesmo registro do dia.
- **Marcar:** na enquete, com `/marcar` ou no app. As marcas se somam.
- **Pausa automática** depois de 3 dias sem resposta, com aviso na Home e em Checklists para retomar.
- **Análise:** conclusão, sequência, ranking das metas e calendário. Dia em que a meta não foi enviada não conta como falha.

**Onde:** `/checklists/lista`, `/checklists/analise` · `/api/checklists` · `services/{checklistDispatcher,checklistRecurrence,checklistDia,metaSemanal}.ts`

## 8. Lembretes e diário

- **Lembretes livres:** "me lembra de ligar para o dentista amanhã às 9h" no WhatsApp, `/lembrar` ou a página. Aceita uma vez, todo dia, dias úteis, dias da semana e dia do mês. Sem hora, sai às 9h. Se o WhatsApp estava fora do ar, sai depois com aviso de atraso.
- **Diário:** notas com `/nota` ou no app. Cada dia junta as notas, os checklists, os gastos e as contas pagas, e a busca procura nas notas.

**Onde:** `/lembretes`, `/diario` · `/api/lembretes`, `/api/diario` · `services/{lembreteTexto,lembretes,diario}.ts`

## 9. WhatsApp

### O que o Rotina manda

| Mensagem | Quando sai |
| --- | --- |
| Lembrete de conta | Alguns dias antes e no dia do vencimento, no horário da pessoa |
| Checklist | No horário do checklist ou da meta |
| Lembrete livre | No minuto marcado |
| Resumo semanal | 8h do dia escolhido |
| Fechamento do mês | Dia 1º, 8h |
| Limite de gastos do mês | 9h, quando o total passa do limite |
| Limite por categoria | 9h, ao chegar em 80% e em 100% |
| Alvo e stop de ativo | Uma vez por dia, no horário dos alertas de ativos |
| Código de acesso e troca de número | Na hora do pedido |

### Comandos

`/contas`, `/paguei`, `/gasto`, `/hoje`, `/marcar`, `/lembrar`, `/lembretes`, `/nota`, `/carteira`, `/desfazer` e `/ajuda`. A lista com exemplos fica em `/como-usar`. `/desfazer` volta tudo o que a última mensagem gravou, até 24 horas depois.

### Assistente

Cada pessoa liga o seu, e ele vem desligado. Com ele, uma mensagem sem barra ou a foto de um cupom é lida pela API do Claude, que só devolve quais ações fazer; quem confere, grava e responde é o código dos comandos. Há um limite de mensagens por dia. Sem `ANTHROPIC_API_KEY` no servidor, o recurso não aparece.

### Entrega

- **Sem repetição:** cada envio reserva a vez no banco antes de sair, então duas instâncias não mandam a mesma mensagem.
- **Reenvio:** quando é certo que não chegou, tenta de novo em 5, 15, 45 e 120 minutos, só no mesmo dia. Na dúvida, não repete.
- **Sessão vigiada:** conferida a cada minuto. Fora por 5 minutos, o app avisa e o admin é notificado.
- **Hora perdida:** se o servidor reinicia na virada da hora, o que era daquela hora roda assim que ele volta.

**Onde:** `scheduler.ts`, `dispatcher.ts` · `/api/webhooks/waha-poll`, `/api/waha` · `services/{whatsappCommands,whatsappCommandHandler,acoesWhatsapp,desfazer,assistente,assistenteWhatsapp,claude,messageClaim,filaReenvio,wahaMonitor}.ts`

## 10. Home, notificações e ajuda

- **Home:** contas que vencem, checklist de hoje com marcação direta, gastos do mês contra o limite, patrimônio, maiores variações e avisos de checklist pausado e de WhatsApp desconectado.
- **Notificações:** próximos envios e histórico, com enviar agora, cancelar e reenviar.
- **Como usar:** guia por assunto, com os comandos e as dúvidas mais comuns.

**Onde:** `/`, `/notificacoes`, `/como-usar` · `/api/occurrences/upcoming`, `/api/notifications`

## 11. Administração

Só para administradores (`users.is_admin`).

- **Visão geral:** usuários ativos, mensagens do dia e falhas recentes.
- **Usuários:** uso e linha do tempo de cada um, apagar usuário e limpar os cadastros vazios.
- **Mensagens e Erros:** tudo o que foi enviado, ignorado ou falhou, e os erros da API e das tarefas agendadas. Texto escrito pelos usuários não é gravado.
- **Saúde:** sessão do WhatsApp, últimas execuções, fila de reenvio, envios sem confirmação e uso das APIs no mês.

**Onde:** `/admin` · `/api/admin` · `services/{activityLog,adminAccess,adminDatas}.ts`

## 12. Integrações externas

| Serviço | Para quê | Sem ele |
| --- | --- | --- |
| WAHA | Enviar e receber no WhatsApp | Nada é enviado; o app avisa |
| brapi.dev | Cotação de ações e FIIs, e o Ibovespa | Vale a última cotação guardada |
| CoinGecko | Cotação de criptomoedas | Vale a última cotação guardada |
| Banco Central (SGS) | CDI, Selic e IPCA | Usa as séries já guardadas; o comparativo mostra só o que tiver |
| API do Claude | Assistente e foto de cupom | O recurso não aparece |

As chaves e endereços estão descritos no `CLAUDE.md` e no `.env.example`.
