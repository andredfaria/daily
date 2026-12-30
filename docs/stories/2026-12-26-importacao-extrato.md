# Importação de extrato (OFX e CSV)

**Data:** 2026-12-26
**Status:** Concluída

## Contexto

O roadmap pedia importar o extrato do banco com categorização e sem duplicar o que já foi anotado.

## Objetivo

Trazer os gastos do banco para o app em um passo, com conferência antes de gravar.

## Solução

- `/gastos/importar`: a pessoa escolhe o arquivo, confere a prévia e grava. Nada é gravado na prévia.
- `services/extrato.ts` lê OFX (SGML e XML) e CSV de conta e de cartão, com os formatos de Nubank, Inter, Bradesco, Caixa, Itaú e C6 cobertos em teste.
- `services/importacaoExtrato.ts` monta a prévia: limpa o nome, sugere categoria e aponta o que parece repetido.
- Cada importação é um lote e pode ser desfeita inteira.

## Decisões

- A identidade do lançamento (`import_ref`) é o hash de conta, data, valor, descrição e ordem entre iguais. O FITID do OFX não serve: alguns bancos o mudam a cada exportação.
- Vêm marcados só os gastos sem suspeita. Gasto já anotado (mesmo valor, até 3 dias), conta, pagamento de fatura e aplicação vêm desmarcados, com o motivo.
- Entradas vêm desmarcadas: nem todo Pix recebido é receita.
- Categoria: primeiro a que a pessoa já usou para o mesmo nome, depois a dedução por palavra-chave.
- O sinal do CSV é um palpite; o botão "Valor positivo é gasto" corrige.

## Checklist

- [x] Migration `047_importacao_extrato`
- [x] Leitor de OFX e CSV com testes
- [x] Prévia, gravação, importações recentes e desfazer
- [x] Teste de integração
- [x] Tela conferida a 375px e no desktop

## Arquivos

- `backend/src/services/{extrato,importacaoExtrato,importacaoStore}.ts`, `backend/src/routes/importacao.ts`
- `src/pages/gastos/ImportarExtrato.tsx`, `src/api/importacao.ts`, `src/utils/extrato.ts`, `src/components/ui/Interruptor.tsx`
- `nginx.conf` (corpo de até 4 MB em `/api/`)
