import pool from '../db'
import { VariacaoDaConta, compararComMedia } from './variacaoContaMath'

/**
 * Compara o valor real de um vencimento com os pagamentos anteriores da conta.
 * Só entra conta variável com valor real: a paga em um clique fica com a
 * estimativa, que puxaria a média para o valor cadastrado.
 */

/** Pagamento cujo valor vai ser comparado com os anteriores da mesma conta. */
interface PagamentoComparado {
  id: string
  bill_id: string | null
  due_date: string
  amount: number | string
}

/** Limiar do aviso (%) escolhido pelo usuário; null = desligado. */
async function limiteDoUsuario(userId: string): Promise<number | null> {
  const [[u]]: any = await pool.query('SELECT bill_variation_alert_pct AS pct FROM users WHERE id = ?', [userId])
  return u?.pct ?? null
}

/**
 * Variação de cada pagamento que fugiu da média dos anteriores; os demais ficam
 * de fora do mapa. A média é da conta, pague quem pagar; o limite é de `userId`.
 */
export async function variacoesDosPagamentos(
  userId: string, pagamentos: PagamentoComparado[],
): Promise<Map<string, VariacaoDaConta>> {
  const achadas = new Map<string, VariacaoDaConta>()
  const contas = [...new Set(pagamentos.flatMap((p) => p.bill_id ?? []))]
  const limite = contas.length > 0 ? await limiteDoUsuario(userId) : null
  if (limite === null) return achadas

  const [historico]: any = await pool.query(
    `SELECT p.bill_id, p.amount, p.due_date
       FROM bill_payments p JOIN bill_occurrences o ON o.id = p.occurrence_id JOIN bills b ON b.id = p.bill_id
      WHERE p.bill_id IN (?) AND b.is_fixed = 0 AND o.amount_is_actual = 1 ORDER BY p.due_date DESC`,
    [contas],
  )
  for (const p of pagamentos) {
    const anteriores = historico
      .filter((h: any) => h.bill_id === p.bill_id && h.due_date < p.due_date)
      .map((h: any) => Number(h.amount))
    const v = compararComMedia(Number(p.amount), anteriores, limite)
    if (v) achadas.set(p.id, v)
  }
  return achadas
}

/** A mesma comparação para uma ocorrência que acabou de receber o valor. */
export async function variacaoDaOcorrencia(occurrenceId: string, userId: string): Promise<VariacaoDaConta | null> {
  const [[o]]: any = await pool.query(
    `SELECT o.id, o.bill_id, o.amount, o.due_date FROM bill_occurrences o JOIN bills b ON b.id = o.bill_id
      WHERE o.id = ? AND b.is_fixed = 0 AND o.amount_is_actual = 1`,
    [occurrenceId],
  )
  return o ? (await variacoesDosPagamentos(userId, [o])).get(o.id) ?? null : null
}
