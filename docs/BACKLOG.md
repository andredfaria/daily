# Rotina: backlog de funcionalidades

Atualizado em 2026-12-29. São 20 ideias: 8 pequenas, 7 médias e 5 grandes.

Cada item foi conferido contra o código, para não repetir o que já existe. As pendências técnicas (CI, testes de rota, segurança) continuam em [MELHORIAS-E-ROADMAP.md](MELHORIAS-E-ROADMAP.md); algumas features de lá aparecem aqui detalhadas.

**Tamanho**

- **P**: reaproveita tabelas e fluxos existentes; no máximo uma coluna ou tabela simples.
- **M**: tabela nova, tela nova ou integração externa simples.
- **G**: mexe na arquitetura, depende de serviço externo ou deve ser entregue em fases.

## Visão geral

✅ = implementada. Faltam a 13, a 15, a 16 e o PDF do boleto da 17.

| # | Feature | Tamanho | Área | Valor | Depende de |
| --- | --- | --- | --- | --- | --- |
| 1 | `/desfazer` ✅ | P | WhatsApp | Alto | |
| 2 | "Quanto ainda posso gastar" no `/gasto` e em `/resumo` ✅ | P | WhatsApp, Gastos | Alto | |
| 3 | Reagir ao lembrete com 👍 para marcar como paga ✅ | P | WhatsApp, Contas | Alto | |
| 4 | `/nota`: diário rápido ✅ | P | WhatsApp, Rotina | Médio | |
| 5 | Lembrete noturno do que falta no checklist ✅ | P | Checklists | Alto | |
| 6 | Aviso de conta variável fora do normal ✅ | P | Contas | Médio | |
| 7 | Instalar o app no celular (PWA) ✅ | P | Plataforma | Médio | |
| 8 | Vencimentos na agenda do celular (link ICS) ✅ | P | Contas | Médio | |
| 9 | `/lembrar`: lembretes livres ✅ | M | WhatsApp, Rotina | Alto | |
| 10 | `/registrar`: água, peso, sono e o que mais quiser medir ✅ | M | WhatsApp, Rotina | Alto | |
| 11 | Limite por categoria ✅ | M | Gastos | Alto | |
| 12 | Receitas e saldo do mês ✅ | M | Finanças | Alto | |
| 13 | Lista de compras | M | WhatsApp, Gastos | Médio | |
| 14 | Metas de economia ✅ | M | Finanças | Médio | 12 (opcional) |
| 15 | Treino do Strava marca o checklist | M | Checklists | Médio | |
| 16 | Gasto por áudio | G | WhatsApp, IA | Alto | 1 |
| 17 | Gasto por foto do cupom ✅ e conta por PDF do boleto | G | WhatsApp, IA | Alto | 1, 16 |
| 18 | Assistente em linguagem natural ✅ | G | WhatsApp, IA | Alto | 1, 16 |
| 19 | Importar extrato do banco (OFX/CSV) ✅ | G | Finanças | Alto | |
| 20 | Contas compartilhadas (casal/família) ✅ | G | Plataforma | Médio | |

## Por onde começar

1. ✅ **Tirar atrito do dia a dia:** as 8 pequenas, implementadas em 2026-12-25.
2. ✅ **O Rotina vira rotina de verdade:** 9 e 10, implementadas em 2026-12-25.
3. ✅ **Visão completa do dinheiro:** 11, 12 e 14.
4. **IA no WhatsApp:** 18 e a foto da 17 já existem; faltam o áudio (16) e o PDF do boleto (17).

---

## Pequenas

### 1. `/desfazer` ✅

Apaga o último registro feito pelo WhatsApp: gasto, item marcado ou conta paga.

```
Você:   /gasto 450 mercado
Rotina: 💸 Anotado: mercado — R$ 450,00
Você:   /desfazer
Rotina: ↩️ Apaguei: mercado — R$ 450,00
```

- **Pronto quando:** desfaz só o último comando que gravou, até 24 h depois, e a resposta diz o que foi desfeito. Repetir o comando não desfaz o anterior por engano.
- **Técnico:** guardar a última ação de cada usuário (tipo e id). Conta paga usa o `desmarcarPaga` existente. O item sai do checklist do dia mesmo que tenha sido votado depois na enquete; um novo voto volta a valer.

### 2. "Quanto ainda posso gastar" no `/gasto` e em `/resumo` ✅

Hoje o alerta só chega depois que o limite estourou. A ideia é avisar antes.

```
💸 Anotado: mercado — R$ 45,00
Gastos do mês: R$ 1.240,00 de R$ 2.000,00
Restam R$ 760,00, uns R$ 63 por dia
```

- **Pronto quando:** a resposta do `/gasto` traz o restante e o valor por dia (só para quem tem limite); `/resumo` mostra gasto de hoje, do mês e do fim de semana; há um aviso único ao passar de 80%.
- **Técnico:** usa `monthly_expense_budget_limit` e `weekend_expense_goal`. O aviso de 80% precisa de trava mensal em `message_claims`; a do alerta atual é diária.

### 3. Reagir ao lembrete com 👍 para marcar como paga ✅

O lembrete chega, você paga e reage à mensagem. Sem digitar nada.

- **Pronto quando:** 👍 ou ✅ marca aquele vencimento e o bot confirma. Conta variável sem valor real recebe a pergunta do valor, como já faz o `/paguei`. Tirar a reação não desmarca; para isso existe o `/desfazer`.
- **Técnico:** assinar `message.reaction` em `WEBHOOK_EVENTS`. O lembrete já grava `notifications.waha_message_id`. Comparar pelo id curto, como nas enquetes, porque o formato varia, e conferir se quem reagiu é o dono da conta.

### 4. `/nota`: diário rápido ✅

`/nota consulta com o dentista foi boa, voltar em 6 meses`

- **Pronto quando:** a nota fica salva com data e hora; `/notas` devolve as últimas 5; o app tem uma linha do tempo com busca, edição e exclusão.
- **Técnico:** tabela `notes`. O texto não pode ir para `activity_log`, pela regra que já vale para os comandos.

### 5. Lembrete noturno do que falta no checklist ✅

Às 21h, uma única mensagem: "Faltam 2 de 5: Ler e Água".

- **Pronto quando:** é opcional por checklist, com hora escolhida; não envia se tudo foi marcado nem se não houve envio no dia; no máximo uma vez por dia.
- **Técnico:** coluna de hora em `checklists`, tick horário atual e trava em `message_claims`. Usar `poll_items` para saber o que foi pedido no dia.

### 6. Aviso de conta variável fora do normal ✅

"Luz veio R$ 287,00, 38% acima da média dos últimos 6 pagamentos."

- **Pronto quando:** aparece ao informar o valor real no app ou pelo `/paguei`, só para conta variável com pelo menos 3 pagamentos e diferença acima de 20%.
- **Técnico:** é o item F3 do `TODO.md`, que estava parado por falta do valor real. Ele já existe em `bill_payments` e em `amount_is_actual`.

### 7. Instalar o app no celular (PWA) ✅

Ícone na tela de início e abertura em tela cheia, sem barra do navegador.

- **Pronto quando:** instala no Android e no iPhone. Sem internet, mostra uma tela avisando, em vez de erro.
- **Técnico:** faltam manifest, ícones de 192 e 512 px e service worker. Não guardar respostas de `/api` em cache: são dados financeiros.

### 8. Vencimentos na agenda do celular (link ICS) ✅

Um link para assinar no Google Agenda ou no Calendário do iPhone. As contas aparecem no dia do vencimento.

- **Pronto quando:** mostra as contas em aberto dos próximos meses; o link pode ser revogado; o valor só aparece se você quiser.
- **Técnico:** não exige login do Google. Token próprio, só de leitura, no modelo de `atalho_tokens`. Quem define a frequência de atualização é o aplicativo de agenda, então isso não substitui o lembrete.

---

## Médias

### 9. `/lembrar`: lembretes livres ✅

```
/lembrar amanhã 15h dentista
/lembrar sexta comprar presente
/lembrar todo dia 10 trocar o filtro
```

- **Pronto quando:** entende hoje, amanhã, dia da semana, data e hora; a confirmação repete a data entendida; `/lembretes` lista; dá para cancelar pelo WhatsApp e pelo app.
- **Técnico:** tabela `reminders` e leitura de data por regras, sem IA. O agendador roda de hora em hora, então "15h30" exige um tick de minuto só para lembretes. Precisa definir o que fazer com lembrete vencido enquanto o servidor estava fora: sugestão, enviar com aviso de atraso.

### 10. `/registrar`: água, peso, sono e o que mais quiser medir ✅

O checklist responde "fiz ou não fiz". Aqui entra o **quanto**.

```
/registrar peso 82,4
/registrar água 500
Rotina: 💧 Água: 1.500 de 2.000 ml hoje
```

- **Pronto quando:** você cria as próprias medidas, com unidade e meta opcional; cada uma soma no dia (água) ou guarda a última leitura (peso, sono); o app mostra o gráfico; o resumo semanal ganha um bloco.
- **Técnico:** tabelas `metrics` e `metric_entries`. Reaproveita `parseValor` e a busca por nome do `/marcar`. Uma segunda fase pode marcar o item do checklist quando a meta for batida.

### 11. Limite por categoria ✅

"Alimentação: R$ 640 de R$ 800 (80%)."

- **Pronto quando:** cada categoria pode ter um limite mensal; o card "Por categoria" mostra a barra; o WhatsApp avisa uma vez em 80% e uma em 100%.
- **Técnico:** tabela `category_budgets`, com a mesma chave de `expenses.category`. Vale só para gastos: conta continua sem limite. Apagar a categoria apaga o limite.

### 12. Receitas e saldo do mês ✅

**Feito em 2026-12-26.** Em Planejamento › Saldo. Não há `/recebi`: a receita é anotada no app.

`/recebi 5000 salário`. O app passa a mostrar quanto entrou, quanto saiu e quanto sobra depois das contas em aberto.

- **Pronto quando:** aceita receita avulsa e mensal; a Home mostra o saldo previsto; o fechamento mensal inclui a linha.
- **Técnico:** tabela `incomes`. Saldo previsto = receitas − contas pagas − contas em aberto − gastos. É uma previsão, não o saldo do banco, e a tela precisa dizer isso.

### 13. Lista de compras

```
/comprar café, detergente e pilha
/lista
/comprei café 18,90
```

- **Pronto quando:** `/comprei` tira da lista e, com valor, anota o gasto; o app mostra a mesma lista.
- **Técnico:** tabela `shopping_items`. Item com link pode virar uma compra na aba Compras. Combina com o item 20, para a lista da casa.

### 14. Metas de economia ✅

**Feito em 2026-12-26.** Em Planejamento › Economias. Não há `/guardei`: o aporte é anotado no app.

"Viagem: R$ 3.200 de R$ 8.000. Faltam R$ 800 por mês até junho."

- **Pronto quando:** tem nome, valor, data e aportes (`/guardei 300 viagem`); o app mostra o progresso e o ritmo necessário.
- **Técnico:** tabelas `savings_goals` e `savings_entries`. É diferente das metas por período, que limitam gasto. Na tela, usar outro nome, como "Objetivos".

### 15. Treino do Strava marca o checklist

Terminou a corrida, o item "Treino" do dia aparece marcado.

- **Pronto quando:** você conecta a conta e escolhe qual item cada tipo de atividade marca; desconectar apaga os tokens.
- **Técnico:** OAuth e webhook do Strava, com tokens cifrados como em `pixCrypto`. A marcação entra em `command_marked`. Treino antes do envio da enquete precisa ficar guardado até ela existir.
- **Conferir antes:** segundo fontes consultadas em 2026-12, o acesso padrão à API exige assinatura do Strava e limita a cerca de 10 atletas. Serve para uso pessoal, não para abrir a todos.

---

## Grandes

### 16. Gasto por áudio

Mandar "gastei quarenta e cinco no mercado" por voz.

- **Fases:** (1) transcrever e anotar gasto; (2) aceitar os outros comandos.
- **Pronto quando:** a resposta mostra o que foi entendido; se o valor não ficou claro, pergunta em vez de gravar; áudio longo é recusado; o arquivo não é guardado.
- **Técnico:** a documentação do WAHA indica que o evento `message` traz a mídia; falta confirmar na versão e na engine instaladas. Exige um serviço de transcrição, com custo por uso e limite por usuário. O `.env.example` tem `OPENROUTER_API_KEY`, mas nenhum código a usa.
- **Privacidade:** o áudio sai para um terceiro. O recurso deve começar desligado, com aviso. Hoje mensagem sem `/` é ignorada, e isso precisa continuar para quem não ativar.

### 17. Gasto por foto do cupom e conta por PDF do boleto

**Feito em parte (2026-12-26).** A foto do cupom vira gasto pelo assistente. O PDF do boleto falta.

Foto do cupom vira gasto. PDF do boleto vira conta com valor, vencimento e código de barras.

- **Fases:** (1) cupom: total, loja e data; (2) boleto em PDF, lendo a linha digitável; (3) associar o boleto a uma conta já cadastrada.
- **Pronto quando:** nada é gravado sem confirmação na conversa; o boleto preenche o valor real da conta variável.
- **Técnico:** precisa guardar um rascunho aguardando "sim". No boleto, tentar primeiro o texto do PDF e validar os dígitos verificadores, sem IA. Vale a mesma regra de privacidade do item 16.

### 18. Assistente em linguagem natural ✅

**Feito em 2026-12-26.** Desligado por padrão e só existe com `ANTHROPIC_API_KEY`. Ainda não foi testado com a API de verdade.

```
Você:   quanto gastei com restaurante esse mês?
Rotina: R$ 312,00 em 7 gastos, 18% menos que em novembro
```

- **Fases:** (1) perguntas, só leitura; (2) registros, com confirmação; (3) sugestões no resumo semanal.
- **Pronto quando:** os números sempre vêm do banco; os comandos com `/` continuam funcionando sem IA; há limite de uso por usuário.
- **Técnico:** o modelo escolhe entre funções fechadas, as mesmas dos comandos, e nunca escreve SQL. O `userId` vem do servidor, não do modelo. Chave PIX e código de boleto nunca entram no contexto.

### 19. Importar extrato do banco (OFX/CSV) ✅

**Feito em 2026-12-26.** Em Gastos › Importar extrato.

Enviar o arquivo do banco e revisar os gastos antes de salvar.

- **Fases:** (1) OFX com revisão; (2) CSV com escolha das colunas; (3) reconhecer pagamento de conta já cadastrada.
- **Pronto quando:** importar o mesmo arquivo duas vezes não duplica; o que já foi anotado pelo `/gasto` aparece como possível repetido; a importação inteira pode ser desfeita.
- **Técnico:** guardar o identificador da transação e o lote. Reaproveita `inferirCategoria`. O cuidado principal é não contar duas vezes a fatura do cartão e as compras dela.

### 20. Contas compartilhadas (casal/família) ✅

**Feito em 2026-12-26.** Só a fase 1: convite e contas. Gastos da casa, "quem deve quanto" e listas em comum continuam em aberto.

Uma casa com duas ou mais pessoas: contas, gastos e lista de compras em comum.

- **Fases:** (1) convite e contas compartilhadas; (2) gastos da casa e "quem deve quanto"; (3) checklist e lista em comum.
- **Pronto quando:** cada pessoa escolhe o que é da casa e o que é só dela; o lembrete vai para o responsável; quando um paga, o outro é avisado; ao sair da casa, o histórico permanece.
- **Técnico:** é a maior mudança de modelo, porque as consultas filtram por `user_id`. Escrever a especificação antes e ter testes de permissão com banco real, pois o risco é mostrar dado de uma pessoa a outra.

---

## Regras para todo comando novo

- Tomar a trava `command_reply` antes de gravar, para a reentrega do webhook não duplicar.
- Atualizar a ajuda em `whatsappCommands.ts` e a lista em `src/utils/comandosWhatsapp.ts`.
- Não gravar texto digitado pelo usuário em `activity_log`.
- Calcular datas em São Paulo, porque o servidor roda em UTC.

## Referências

- [WAHA: eventos](https://waha.devlike.pro/docs/how-to/events/) e [recebimento de mensagens](https://waha.devlike.pro/docs/how-to/receive-messages/)
- [Strava: política da API](https://www.strava.com/legal/api_policy) e [mudanças no programa de desenvolvedores](https://communityhub.strava.com/insider-journal-9/an-update-to-our-developer-program-13428)
