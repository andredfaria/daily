import pool from '../db'
import { Medida, RegistroDoDia, serieDiaria } from './medidas'

export async function carregarMedidas(userId: string): Promise<Medida[]> {
  const [rows]: any = await pool.query(
    'SELECT id, name, unit, mode, goal FROM metrics WHERE user_id = ? ORDER BY created_at, name', [userId],
  )
  return rows.map((r: any) => ({ id: r.id, nome: r.name, unidade: r.unit, modo: r.mode, meta: r.goal === null ? null : Number(r.goal) }))
}

/** Série diária de cada medida entre as datas (inclusive), por id. */
export async function seriesDasMedidas(
  userId: string, medidas: Medida[], de: string, ate: string,
): Promise<Map<string, RegistroDoDia[]>> {
  const [rows]: any = await pool.query(
    `SELECT metric_id, DATE_FORMAT(entry_date, '%Y-%m-%d') AS dia, value
       FROM metric_entries WHERE user_id = ? AND entry_date BETWEEN ? AND ?
      ORDER BY entry_date, created_at, id`,
    [userId, de, ate],
  )
  const porMedida = new Map<string, RegistroDoDia[]>()
  for (const r of rows) {
    const lista = porMedida.get(r.metric_id) ?? []
    lista.push({ dia: r.dia, valor: Number(r.value) })
    porMedida.set(r.metric_id, lista)
  }
  return new Map(medidas.map((m) => [m.id, serieDiaria(porMedida.get(m.id) ?? [], m.modo)]))
}

export async function criarMedida(userId: string, m: Omit<Medida, 'id'>): Promise<Medida> {
  const [[{ id }]]: any = await pool.query('SELECT UUID() AS id')
  await pool.query(
    'INSERT INTO metrics (id, user_id, name, unit, mode, goal) VALUES (?, ?, ?, ?, ?, ?)',
    [id, userId, m.nome, m.unidade, m.modo, m.meta],
  )
  return { id, ...m }
}
