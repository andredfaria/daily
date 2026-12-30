# Contas compartilhadas entre casal ou família

**Data:** 2026-12-26
**Status:** Concluída

## Contexto

Cada pessoa só via as próprias contas. Quem divide a casa cadastrava tudo em dobro e não sabia se o outro já tinha pagado.

## Objetivo

Duas ou mais pessoas veem as mesmas contas da casa, recebem o lembrete e sabem quem pagou. O resto continua privado.

## Solução

- **Convite por link** em Configurações › Contas compartilhadas. Vale 7 dias e serve para uma pessoa.
- **Compartilhamento conta a conta**: em "Escolher contas" ou no formulário da conta.
- **Na lista**, selo "Compartilhada" nas suas e "De Camila" nas dos outros. O pagamento mostra quem pagou: "Paga por Rafael em 26/12".
- **No WhatsApp**, cada pessoa recebe o lembrete no próprio horário, com a forma de pagamento. `/contas` e `/paguei` valem para as contas do grupo.

## Decisões

- Um grupo por pessoa, com até 10. Ele nasce no primeiro convite e acaba quando sobra uma pessoa.
- Só contas são divididas. Gastos, investimentos, checklists e diário continuam de cada um.
- Editar, desativar, excluir e deixar de compartilhar é só de quem cadastrou.
- **Totais:** a conta paga entra para quem pagou; em aberto, para quem cadastrou. Assim ninguém conta a mesma conta duas vezes.
- Um pagamento só é corrigido ou desfeito por quem pagou ou por quem cadastrou a conta.
- Categoria criada pelo dono aparece como "Outro" para os demais.
- Quem está há mais tempo no grupo pode tirar os outros. Quem sai leva as próprias contas de volta e mantém o histórico do que pagou.
- Ninguém recebe mensagem quando alguém entra no grupo ou paga.
- O banco guarda só o hash do convite. Um link novo cancela o anterior.

## Limite conhecido

Quando uma pessoa apaga a conta no Rotina, somem também os pagamentos que ela fez em contas dos outros. O vencimento continua pago e passa a contar para quem cadastrou na Análise, mas não no Fechamento do mês.

## Corrigido junto

- Conta que vencia **hoje** não aparecia nas próximas contas da Home: a data era comparada com a hora atual.
- A Home ficava mais larga que a tela do celular enquanto carregava.
- Quem abria um link sem estar logado caía na Home depois do código. Agora volta para a tela que tinha pedido.

## Checklist

- [x] Migration `051_contas_compartilhadas`
- [x] 15 cenários de integração: convite, visibilidade, pagamento, totais, lembretes, saída e exclusão
- [x] Fluxo completo no navegador com duas pessoas, no celular e no computador

## Arquivos

- `backend/src/services/{contaVisivel,grupoStore,transacao}.ts`, `backend/src/routes/grupo.ts`
- `backend/src/{dispatcher.ts,routes/{bills,occurrences}.ts,services/billPayment.ts}`
- `src/components/conta/{ContasCompartilhadasCard,EscolherContas}.tsx`, `src/pages/Convite.tsx`
- `src/pages/{BillForm,contas/ContasLista}.tsx`
