import pool from '../db'
import { MAXIMO_PAGAMENTOS, VariacaoDaConta, compararComMedia } from './variacaoContaMath'

/**
 * Compara o valor real de um vencimento com os pagamentos anteriores da conta.
 * Só entra pagamento com valor real: conta paga em um clique fica com a
 * estimativa, que puxaria a média para o valor cadastrado.
 */
export async function variacaoDaConta(occurrenceId: string): Promise<VariacaoDaConta | null> {
  const [atual]: any = await pool.query(
    `SELECT o.bill_id, o.amount, DATE_FORMAT(o.due_date, '%Y-%m-%d') AS due_date
       FROM bill_occurrences o JOIN bills b ON b.id = o.bill_id
      WHERE o.id = ? AND b.is_fixed = 0 AND o.amount_is_actual = 1`,
    [occurrenceId],
  )
  if (!atual.length) return null
  const [rows]: any = await pool.query(
    `SELECT p.amount FROM bill_payments p JOIN bill_occurrences o ON o.id = p.occurrence_id
      WHERE p.bill_id = ? AND o.amount_is_actual = 1 AND p.due_date < ?
      ORDER BY p.due_date DESC LIMIT ?`,
    [atual[0].bill_id, atual[0].due_date, MAXIMO_PAGAMENTOS],
  )
  return compararComMedia(Number(atual[0].amount), rows.map((r: any) => Number(r.amount)))
}
