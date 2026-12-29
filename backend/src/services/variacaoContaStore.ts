import pool from '../db'
import { Variacao, calcularVariacao, passouDoLimite } from './variacaoConta'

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
): Promise<Map<string, Variacao>> {
  const achadas = new Map<string, Variacao>()
  const contas = [...new Set(pagamentos.flatMap((p) => p.bill_id ?? []))]
  const limite = contas.length > 0 ? await limiteDoUsuario(userId) : null
  if (limite === null) return achadas

  const [historico]: any = await pool.query(
    `SELECT bill_id, amount, DATE_FORMAT(due_date, '%Y-%m-%d') AS due_date
       FROM bill_payments WHERE bill_id IN (?) ORDER BY due_date DESC`,
    [contas],
  )
  for (const p of pagamentos) {
    const anteriores = historico
      .filter((h: any) => h.bill_id === p.bill_id && h.due_date < p.due_date)
      .map((h: any) => Number(h.amount))
    const v = calcularVariacao(Number(p.amount), anteriores)
    if (passouDoLimite(v, limite)) achadas.set(p.id, v)
  }
  return achadas
}

/** A mesma comparação para uma ocorrência que acabou de receber o valor. */
export async function variacaoDaOcorrencia(occurrenceId: string, userId: string): Promise<Variacao | null> {
  const [[o]]: any = await pool.query(
    `SELECT id, bill_id, amount, DATE_FORMAT(due_date, '%Y-%m-%d') AS due_date
       FROM bill_occurrences WHERE id = ?`,
    [occurrenceId],
  )
  return o ? (await variacoesDosPagamentos(userId, [o])).get(o.id) ?? null : null
}
