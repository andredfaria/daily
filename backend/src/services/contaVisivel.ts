/**
 * Contas compartilhadas: trechos de SQL para consultas com `bills b` e
 * `bill_occurrences o`. A conta é sempre de quem cadastrou (`bills.user_id`);
 * `bills.household_id` só abre para o grupo ver, receber o lembrete e pagar.
 *
 * Quem lista contas usa contaVisivel; quem soma dinheiro usa DESPESA_DE.
 * `quemVe` é uma coluna ou, no padrão, um parâmetro da consulta.
 */

/** Conta que a pessoa enxerga: a dela ou a compartilhada no grupo dela. No padrão, dois parâmetros. */
export const contaVisivel = (quemVe = '?'): string =>
  `(b.user_id = ${quemVe} OR b.household_id = (SELECT hm.household_id FROM household_members hm WHERE hm.user_id = ${quemVe}))`

/** Primeiro nome de um `users`, em SQL. */
export const primeiroNome = (alias: string): string =>
  `COALESCE(NULLIF(SUBSTRING_INDEX(TRIM(${alias}.name), ' ', 1), ''), 'outra pessoa')`

export const COM_DONO = 'JOIN users dono ON dono.id = b.user_id'

/** A conta de outra pessoa sai como "Luz de Rafa", para não confundir com a própria. Pede COM_DONO; no padrão, um parâmetro. */
export const nomeDaConta = (quemVe = '?'): string =>
  `IF(b.user_id = ${quemVe}, b.name, CONCAT(b.name, ' de ', ${primeiroNome('dono')}))`

export const COM_PAGADOR = 'LEFT JOIN bill_payments pg ON pg.occurrence_id = o.id'

/**
 * De quem é a despesa: de quem pagou ou, em aberto, de quem cadastrou. Assim
 * cada conta entra uma vez só no grupo. Pede COM_PAGADOR; um parâmetro.
 */
export const DESPESA_DE = 'COALESCE(pg.user_id, b.user_id) = ?'

/** Categoria criada por uma pessoa não existe para a outra: vale a gravada no pagamento. */
export const CATEGORIA_DA_DESPESA = "COALESCE(IF(pg.user_id <> b.user_id, pg.category, b.category), 'outro')"
