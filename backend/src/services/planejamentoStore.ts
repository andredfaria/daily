import pool from '../db'
import { formatDateSaoPaulo } from './assetMath'
import { Assinatura, detectarAssinaturas } from './assinaturas'
import { centavos, somarDias, somarMeses, ultimoDiaDoMes } from './datas'
import { progressoDaMeta } from './economias'
import { ErroHttp } from './erroPublico'
import { fechamentoContas, historicoContas } from './fechamentoContas'
import { Receita, Saldo, TipoReceita, deveSeparar, fimAntesDe, montarSaldo, receitasDoMes } from './receitas'

/** Banco do Planejamento: receitas, saldo do mês, metas de economia e assinaturas. */

// ─── Receitas e saldo ──────────────────────────────────────────────────────

export async function listarReceitas(userId: string): Promise<Receita[]> {
  const [rows]: any = await pool.query(
    `SELECT id, name, amount, kind, DATE_FORMAT(received_on, '%Y-%m-%d') AS received_on,
            DATE_FORMAT(ended_on, '%Y-%m-%d') AS ended_on
       FROM incomes WHERE user_id = ?`,
    [userId],
  )
  return rows.map((r: any) => ({ ...r, amount: Number(r.amount) }))
}

export interface DadosReceita {
  name: string
  amount: number
  kind: TipoReceita
  received_on: string
}

export async function criarReceita(userId: string, d: DadosReceita): Promise<void> {
  await pool.query(
    'INSERT INTO incomes (user_id, name, amount, kind, received_on) VALUES (?, ?, ?, ?, ?)',
    [userId, d.name, d.amount, d.kind, d.received_on],
  )
}

async function receitaDoUsuario(userId: string, id: string): Promise<Receita> {
  const achada = (await listarReceitas(userId)).find((r) => r.id === id)
  if (!achada) throw new ErroHttp(404, 'Receita não encontrada')
  return achada
}

/**
 * Edita a receita vista no mês aberto. A mensal que já valia antes dele é
 * dividida: o passado fica como foi, a versão nova vale de `mes` em diante.
 */
export async function editarReceita(userId: string, id: string, mes: string, d: DadosReceita): Promise<void> {
  const atual = await receitaDoUsuario(userId, id)
  if (!deveSeparar(atual, mes)) {
    await pool.query(
      `UPDATE incomes SET name = ?, amount = ?, kind = ?, received_on = ?, ended_on = IF(? = 'once', NULL, ended_on)
        WHERE id = ? AND user_id = ?`,
      [d.name, d.amount, d.kind, d.received_on, d.kind, id, userId],
    )
    return
  }
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    await conn.query('UPDATE incomes SET ended_on = ? WHERE id = ? AND user_id = ?', [fimAntesDe(mes), id, userId])
    await conn.query(
      'INSERT INTO incomes (user_id, name, amount, kind, received_on, ended_on) VALUES (?, ?, ?, ?, ?, ?)',
      [userId, d.name, d.amount, d.kind, d.received_on, d.kind === 'monthly' ? atual.ended_on : null],
    )
    await conn.commit()
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

/** Mensal antiga termina no mês anterior ao aberto; as outras somem. */
export async function apagarReceita(userId: string, id: string, mes: string): Promise<void> {
  const atual = await receitaDoUsuario(userId, id)
  if (deveSeparar(atual, mes)) {
    await pool.query('UPDATE incomes SET ended_on = ? WHERE id = ? AND user_id = ?', [fimAntesDe(mes), id, userId])
  } else {
    await pool.query('DELETE FROM incomes WHERE id = ? AND user_id = ?', [id, userId])
  }
}

async function somar(sql: string, params: unknown[]): Promise<number> {
  const [[r]]: any = await pool.query(sql, params)
  return Number(r.total) || 0
}

export async function saldoDoMes(userId: string, mes: string): Promise<Saldo> {
  const intervalo = [userId, `${mes}-01`, ultimoDiaDoMes(mes)]
  const [receitas, contas, gastos, guardado] = await Promise.all([
    listarReceitas(userId),
    fechamentoContas(userId, mes),
    somar('SELECT SUM(amount) AS total FROM expenses WHERE user_id = ? AND spent_on BETWEEN ? AND ?', intervalo),
    somar('SELECT SUM(amount) AS total FROM savings_deposits WHERE user_id = ? AND deposited_on BETWEEN ? AND ?', intervalo),
  ])
  return montarSaldo({ mes, hoje: formatDateSaoPaulo(new Date()), receitas, contas, gastos, guardado })
}

export interface SaldoResumido { mes: string; receitas: number; saidas: number; saldo: number }

/** Receitas, saídas e saldo dos últimos `n` meses até o corrente, do mais antigo ao mais novo. */
export async function historicoDeSaldo(userId: string, n: number): Promise<SaldoResumido[]> {
  const atual = formatDateSaoPaulo(new Date()).slice(0, 7)
  const [receitas, contas, [gastos]]: any = await Promise.all([
    listarReceitas(userId),
    historicoContas(userId, n),
    pool.query(
      `SELECT DATE_FORMAT(spent_on, '%Y-%m') AS mes, SUM(amount) AS total FROM expenses
        WHERE user_id = ? AND spent_on BETWEEN ? AND ? GROUP BY mes`,
      [userId, `${somarMeses(atual, 1 - n)}-01`, ultimoDiaDoMes(atual)],
    ),
  ])
  const gastosPorMes = new Map<string, number>(gastos.map((g: any) => [g.mes, Number(g.total)]))
  return contas.map((c: any) => {
    const entradas = receitasDoMes(receitas, c.mes).reduce((s, r) => s + r.amount, 0)
    const saidas = c.pago + c.aberto + (gastosPorMes.get(c.mes) ?? 0)
    return { mes: c.mes, receitas: centavos(entradas), saidas: centavos(saidas), saldo: centavos(entradas - saidas) }
  })
}

// ─── Metas de economia ─────────────────────────────────────────────────────

export interface DadosEconomia {
  name: string
  icon: string
  target_amount: number
  target_date: string | null
}

export async function listarEconomias(userId: string): Promise<any[]> {
  const hoje = formatDateSaoPaulo(new Date())
  const [metas]: any = await pool.query(
    `SELECT id, name, icon, target_amount, DATE_FORMAT(target_date, '%Y-%m-%d') AS target_date
       FROM savings_goals WHERE user_id = ? ORDER BY created_at`,
    [userId],
  )
  const [depositos]: any = await pool.query(
    `SELECT id, goal_id, amount, DATE_FORMAT(deposited_on, '%Y-%m-%d') AS deposited_on, note
       FROM savings_deposits WHERE user_id = ? ORDER BY deposited_on DESC, created_at DESC`,
    [userId],
  )
  return metas.map((m: any) => {
    const dela = depositos.filter((d: any) => d.goal_id === m.id).map((d: any) => ({ ...d, amount: Number(d.amount) }))
    const guardado = centavos(dela.reduce((s: number, d: any) => s + d.amount, 0))
    const alvo = Number(m.target_amount)
    return { ...m, target_amount: alvo, guardado, depositos: dela, ...progressoDaMeta(alvo, m.target_date, guardado, hoje) }
  })
}

export async function criarEconomia(userId: string, d: DadosEconomia): Promise<void> {
  await pool.query(
    'INSERT INTO savings_goals (user_id, name, icon, target_amount, target_date) VALUES (?, ?, ?, ?, ?)',
    [userId, d.name, d.icon, d.target_amount, d.target_date],
  )
}

const exigirLinha = (r: any, mensagem: string): void => {
  if (r.affectedRows === 0) throw new ErroHttp(404, mensagem)
}

export async function editarEconomia(userId: string, id: string, d: DadosEconomia): Promise<void> {
  const [r]: any = await pool.query(
    'UPDATE savings_goals SET name = ?, icon = ?, target_amount = ?, target_date = ? WHERE id = ? AND user_id = ?',
    [d.name, d.icon, d.target_amount, d.target_date, id, userId],
  )
  exigirLinha(r, 'Meta não encontrada')
}

export async function apagarEconomia(userId: string, id: string): Promise<void> {
  const [r]: any = await pool.query('DELETE FROM savings_goals WHERE id = ? AND user_id = ?', [id, userId])
  exigirLinha(r, 'Meta não encontrada')
}

/** Valor negativo é retirada; não dá para tirar mais do que está guardado. */
export async function depositar(
  userId: string, goalId: string, d: { amount: number; deposited_on: string; note: string | null },
): Promise<void> {
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    // Trava a meta: duas retiradas ao mesmo tempo não passam juntas pelo saldo.
    const [[meta]]: any = await conn.query('SELECT id FROM savings_goals WHERE id = ? AND user_id = ? FOR UPDATE', [goalId, userId])
    if (!meta) throw new ErroHttp(404, 'Meta não encontrada')
    if (d.amount < 0) {
      const [[s]]: any = await conn.query('SELECT COALESCE(SUM(amount), 0) AS total FROM savings_deposits WHERE goal_id = ?', [goalId])
      if (centavos(Number(s.total) + d.amount) < 0) throw new ErroHttp(400, 'Não há tudo isso guardado nesta meta')
    }
    await conn.query(
      'INSERT INTO savings_deposits (goal_id, user_id, amount, deposited_on, note) VALUES (?, ?, ?, ?, ?)',
      [goalId, userId, d.amount, d.deposited_on, d.note],
    )
    await conn.commit()
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

export async function apagarDeposito(userId: string, goalId: string, id: string): Promise<void> {
  const [r]: any = await pool.query(
    'DELETE FROM savings_deposits WHERE id = ? AND goal_id = ? AND user_id = ?', [id, goalId, userId])
  exigirLinha(r, 'Lançamento não encontrado')
}

// ─── Assinaturas ───────────────────────────────────────────────────────────

/** Janela da busca: cobre duas cobranças de assinatura anual, com folga. */
const DIAS_DE_BUSCA = 760

export async function assinaturasDoUsuario(userId: string): Promise<{
  itens: Assinatura[]; ignoradas: Assinatura[]; totalMensal: number; totalAnual: number
}> {
  const hoje = formatDateSaoPaulo(new Date())
  const [[gastos], [contas], [ignores]]: any = await Promise.all([
    pool.query(
      `SELECT description, amount, category, DATE_FORMAT(spent_on, '%Y-%m-%d') AS data
         FROM expenses WHERE user_id = ? AND spent_on >= ?`, [userId, somarDias(hoje, -DIAS_DE_BUSCA)]),
    pool.query(
      `SELECT name, amount, recurrence_type, category FROM bills
        WHERE user_id = ? AND is_active = 1 AND installments IS NULL AND recurrence_type <> 'once'`, [userId]),
    pool.query('SELECT ref_key FROM subscription_ignores WHERE user_id = ?', [userId]),
  ])
  const todas = detectarAssinaturas(
    gastos.map((g: any) => ({ descricao: g.description, valor: Number(g.amount), data: g.data, categoria: g.category })),
    contas.map((c: any) => ({ nome: c.name, valor: Number(c.amount), recorrencia: c.recurrence_type, categoria: c.category })),
    hoje,
  )
  const fora = new Set(ignores.map((i: any) => i.ref_key))
  const itens = todas.filter((a) => !fora.has(a.chave))
  const totalAnual = centavos(itens.reduce((s, a) => s + a.totalAnual, 0))
  return { itens, ignoradas: todas.filter((a) => fora.has(a.chave)), totalAnual, totalMensal: centavos(totalAnual / 12) }
}

export async function ignorarAssinatura(userId: string, chave: string, ignorar: boolean): Promise<void> {
  await pool.query(
    ignorar
      ? 'INSERT IGNORE INTO subscription_ignores (user_id, ref_key) VALUES (?, ?)'
      : 'DELETE FROM subscription_ignores WHERE user_id = ? AND ref_key = ?',
    [userId, chave],
  )
}
