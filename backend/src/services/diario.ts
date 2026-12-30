import pool from '../db'
import { formatDateSaoPaulo } from './assetMath'
import { somarDias } from './datas'
import { MAX_NOTA } from './notas'
import { lerListaJson } from './whatsappCommands'

/** Diário: notas livres e a linha do tempo, que junta por dia o que o app já registra. */

export const MAX_TEXTO_NOTA = MAX_NOTA

export interface Nota {
  id: string
  texto: string
  /** Instante em que foi escrita (ISO, UTC). */
  em: string
  origem: 'app' | 'whatsapp'
}

export interface DiaDoDiario {
  data: string
  notas: Nota[]
  checklists: Array<{ nome: string; feitos: string[]; total: number }>
  /** null = nenhum gasto no dia. */
  gastos: { total: number; itens: Array<{ descricao: string; valor: number }> } | null
  contas: Array<{ nome: string; valor: number }>
}

/** Devolve o id da nota. */
export async function criarNota(
  userId: string, texto: string, data: string, messageRef: string | null = null, em: Date = new Date(),
): Promise<string> {
  const [[{ novo }]]: any = await pool.query('SELECT UUID() AS novo')
  // message_ref: a reentrega do webhook acha a mesma nota em vez de guardar outra.
  await pool.query(
    `INSERT INTO notes (id, user_id, entry_date, text, source, message_ref, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE id = id`,
    [novo, userId, data, texto, messageRef ? 'whatsapp' : 'app', messageRef, em],
  )
  if (!messageRef) return novo
  const [[{ id }]]: any = await pool.query('SELECT id FROM notes WHERE user_id = ? AND message_ref = ?', [userId, messageRef])
  return id
}

export async function editarNota(userId: string, id: string, texto: string, data: string): Promise<boolean> {
  const [r]: any = await pool.query('UPDATE notes SET text = ?, entry_date = ? WHERE id = ? AND user_id = ?', [texto, data, id, userId])
  if (r.affectedRows > 0) return true
  const [rows]: any = await pool.query('SELECT 1 FROM notes WHERE id = ? AND user_id = ?', [id, userId])
  return rows.length > 0
}

export async function apagarNota(userId: string, id: string): Promise<boolean> {
  const [r]: any = await pool.query('DELETE FROM notes WHERE id = ? AND user_id = ?', [id, userId])
  return r.affectedRows > 0
}

/** Só as notas, da mais nova para a mais velha; `busca` procura no texto. */
export async function buscarNotas(userId: string, busca: string): Promise<Array<Nota & { data: string }>> {
  const [rows]: any = await pool.query(
    `SELECT id, text, source, created_at, DATE_FORMAT(entry_date, '%Y-%m-%d') AS dia
       FROM notes WHERE user_id = ? AND text LIKE ? ORDER BY entry_date DESC, created_at DESC LIMIT 200`,
    [userId, `%${busca.replace(/[\\%_]/g, '\\$&')}%`],
  )
  return rows.map((r: any) => ({ ...daLinha(r), data: r.dia }))
}

const daLinha = (r: any): Nota => ({ id: r.id, texto: r.text, em: new Date(r.created_at).toISOString(), origem: r.source })

/**
 * Dias com alguma coisa registrada, do mais novo para o mais velho, até `dias`
 * dias corridos antes de `ate`. `proximo` é de onde continuar; null = acabou.
 */
export async function linhaDoTempo(userId: string, ate: string, dias = 14): Promise<{ dias: DiaDoDiario[]; proximo: string | null }> {
  const de = somarDias(ate, -(dias - 1))
  const [[notas], [polls], [gastos], [contas], [[antes]]]: any = await Promise.all([
    pool.query(
      `SELECT id, text, source, created_at, DATE_FORMAT(entry_date, '%Y-%m-%d') AS dia
         FROM notes WHERE user_id = ? AND entry_date BETWEEN ? AND ? ORDER BY created_at`,
      [userId, de, ate],
    ),
    pool.query(
      `SELECT c.name, p.selected_options, p.total_count, DATE_FORMAT(p.poll_date, '%Y-%m-%d') AS dia
         FROM checklist_daily_polls p JOIN checklists c ON c.id = p.checklist_id
        WHERE p.user_id = ? AND p.poll_date BETWEEN ? AND ? AND p.status <> 'pending' ORDER BY c.name`,
      [userId, de, ate],
    ),
    pool.query(
      `SELECT description, amount, DATE_FORMAT(spent_on, '%Y-%m-%d') AS dia
         FROM expenses WHERE user_id = ? AND spent_on BETWEEN ? AND ? ORDER BY amount DESC`,
      [userId, de, ate],
    ),
    // O instante do pagamento vira dia em São Paulo fora do SQL: o banco guarda UTC.
    pool.query(
      `SELECT bill_name, amount, paid_at FROM bill_payments
        WHERE user_id = ? AND paid_at >= ? AND paid_at < ? ORDER BY paid_at`,
      [userId, new Date(`${de}T03:00:00Z`), new Date(`${somarDias(ate, 1)}T03:00:00Z`)],
    ),
    pool.query(
      `SELECT DATE_FORMAT(MAX(dia), '%Y-%m-%d') AS dia FROM (
         SELECT MAX(entry_date) AS dia FROM notes WHERE user_id = ? AND entry_date < ?
         UNION ALL SELECT MAX(poll_date) FROM checklist_daily_polls WHERE user_id = ? AND poll_date < ?
         UNION ALL SELECT MAX(spent_on) FROM expenses WHERE user_id = ? AND spent_on < ?
         UNION ALL SELECT DATE(MAX(paid_at)) FROM bill_payments WHERE user_id = ? AND paid_at < ?
       ) t`,
      [userId, de, userId, de, userId, de, userId, new Date(`${de}T03:00:00Z`)],
    ),
  ])

  const porDia = new Map<string, DiaDoDiario>()
  const doDia = (data: string): DiaDoDiario => {
    if (!porDia.has(data)) porDia.set(data, { data, notas: [], checklists: [], gastos: null, contas: [] })
    return porDia.get(data)!
  }
  for (const n of notas) doDia(n.dia).notas.push(daLinha(n))
  for (const p of polls) doDia(p.dia).checklists.push({ nome: p.name || 'Checklist', feitos: lerListaJson(p.selected_options), total: Number(p.total_count) || 0 })
  for (const g of gastos) {
    const d = doDia(g.dia)
    d.gastos ??= { total: 0, itens: [] }
    d.gastos.total = Math.round((d.gastos.total + Number(g.amount)) * 100) / 100
    d.gastos.itens.push({ descricao: g.description, valor: Number(g.amount) })
  }
  for (const c of contas) doDia(formatDateSaoPaulo(new Date(c.paid_at))).contas.push({ nome: c.bill_name, valor: Number(c.amount) })

  return { dias: [...porDia.values()].sort((a, b) => b.data.localeCompare(a.data)), proximo: antes.dia ?? null }
}
