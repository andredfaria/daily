import { randomUUID } from 'crypto'
import pool from '../db'
import { formatDateSaoPaulo } from './assetMath'
import { contaVisivel } from './contaVisivel'
import { mesesEntre, somarDias, somarMeses } from './datas'
import { CATEGORIA_RESERVA, chavesOcultas } from './expenseCategories'
import { carregarCategorias } from './expenseCategoryStore'
import { chaveDaDescricao, type Conhecidos } from './importacaoExtrato'
import { listarReceitas } from './planejamentoStore'
import { receitasDoMes } from './receitas'

/** O que o app já sabe do período do extrato, para a prévia não repetir nada. */
export async function carregarConhecidos(userId: string, de: string, ate: string): Promise<Conhecidos> {
  const [categorias, receitas, [importados], [gastos], [pagas], [abertas], [usadas]]: any[] = await Promise.all([
    carregarCategorias(userId),
    listarReceitas(userId),
    // Sem recorte de data: a pessoa pode ter mudado o dia do gasto depois de importar.
    pool.query(
      `SELECT import_ref FROM expenses WHERE user_id = ? AND import_ref IS NOT NULL
        UNION ALL SELECT import_ref FROM incomes WHERE user_id = ? AND import_ref IS NOT NULL`,
      [userId, userId],
    ),
    pool.query(
      `SELECT amount, description, import_ref, DATE_FORMAT(spent_on, '%Y-%m-%d') AS dia
         FROM expenses WHERE user_id = ? AND spent_on BETWEEN ? AND ?`,
      [userId, somarDias(de, -3), somarDias(ate, 3)],
    ),
    pool.query(
      `SELECT bill_name, amount, paid_at, DATE_FORMAT(due_date, '%Y-%m-%d') AS vencimento
         FROM bill_payments WHERE user_id = ? AND (due_date BETWEEN ? AND ? OR paid_at BETWEEN ? AND ?)`,
      [userId, somarDias(de, -10), somarDias(ate, 10), somarDias(de, -10), somarDias(ate, 11)],
    ),
    pool.query(
      `SELECT b.name, o.amount, DATE_FORMAT(o.due_date, '%Y-%m-%d') AS vencimento
         FROM bill_occurrences o JOIN bills b ON b.id = o.bill_id
        WHERE ${contaVisivel()} AND b.is_active = 1 AND o.paid_at IS NULL AND o.due_date BETWEEN ? AND ?`,
      [userId, userId, somarDias(de, -10), somarDias(ate, 10)],
    ),
    pool.query(
      `SELECT description, category FROM expenses
        WHERE user_id = ? AND category <> ? ORDER BY spent_on DESC, created_at DESC LIMIT 3000`,
      [userId, CATEGORIA_RESERVA],
    ),
  ])

  const ocultas = chavesOcultas(categorias)
  const historico = new Map<string, string>()
  for (const g of usadas) {
    const chave = chaveDaDescricao(g.description)
    // A mais recente vem primeiro e vale.
    if (!historico.has(chave) && !ocultas.has(g.category)) historico.set(chave, g.category)
  }
  const meses = Array.from({ length: mesesEntre(de.slice(0, 7), ate.slice(0, 7)) + 1 }, (_, i) => somarMeses(de.slice(0, 7), i))

  return {
    refs: new Set(importados.map((r: any) => r.import_ref)),
    gastos: gastos.map((g: any) => ({ datas: [g.dia], valor: Number(g.amount), nome: g.description, ref: g.import_ref })),
    contas: [
      ...pagas.map((p: any) => ({
        datas: [p.vencimento, formatDateSaoPaulo(new Date(p.paid_at))], valor: Number(p.amount), nome: p.bill_name,
      })),
      ...abertas.map((o: any) => ({ datas: [o.vencimento], valor: Number(o.amount), nome: o.name })),
    ],
    receitas: meses.flatMap((m) => receitasDoMes(receitas, m)).map((r) => ({ datas: [r.data], valor: r.amount, nome: r.name })),
    historico,
    ocultas,
  }
}

export interface LancamentoEscolhido {
  ref: string
  data: string
  descricao: string
  valor: number
}

/** Grava o que foi escolhido em um lote só. Repetido (mesmo ref) é ignorado, e o total devolvido é o que entrou. */
export async function gravarImportacao(
  userId: string,
  gastos: Array<LancamentoEscolhido & { categoria: string }>,
  receitas: LancamentoEscolhido[],
): Promise<{ lote: string; gastos: number; receitas: number }> {
  const lote = randomUUID()
  const chaves = new Set((await carregarCategorias(userId)).map((c) => c.key))
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    let g = 0
    let r = 0
    if (gastos.length > 0) {
      const [res]: any = await conn.query(
        `INSERT IGNORE INTO expenses (user_id, amount, description, category, spent_on, source, import_ref, import_batch) VALUES ?`,
        [gastos.map((l) => [
          userId, l.valor, l.descricao, chaves.has(l.categoria) ? l.categoria : CATEGORIA_RESERVA, l.data, 'importacao', l.ref, lote,
        ])],
      )
      g = res.affectedRows
    }
    if (receitas.length > 0) {
      const [res]: any = await conn.query(
        `INSERT IGNORE INTO incomes (user_id, name, amount, kind, received_on, import_ref, import_batch) VALUES ?`,
        [receitas.map((l) => [userId, l.descricao, l.valor, 'once', l.data, l.ref, lote])],
      )
      r = res.affectedRows
    }
    await conn.commit()
    return { lote, gastos: g, receitas: r }
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

export interface ImportacaoRecente {
  lote: string
  quando: Date
  gastos: number
  receitas: number
  /** Soma dos gastos. */
  total: number
  de: string
  ate: string
}

export async function importacoesRecentes(userId: string): Promise<ImportacaoRecente[]> {
  const [rows]: any = await pool.query(
    `SELECT lote, MIN(quando) AS quando, SUM(gasto) AS gastos, SUM(1 - gasto) AS receitas, SUM(gasto * valor) AS total,
            DATE_FORMAT(MIN(dia), '%Y-%m-%d') AS de, DATE_FORMAT(MAX(dia), '%Y-%m-%d') AS ate
       FROM (
         SELECT import_batch AS lote, created_at AS quando, 1 AS gasto, amount AS valor, spent_on AS dia
           FROM expenses WHERE user_id = ? AND import_batch IS NOT NULL
         UNION ALL
         SELECT import_batch, created_at, 0, amount, received_on
           FROM incomes WHERE user_id = ? AND import_batch IS NOT NULL
       ) t
      GROUP BY lote ORDER BY quando DESC LIMIT 5`,
    [userId, userId],
  )
  return rows.map((r: any) => ({ ...r, gastos: Number(r.gastos), receitas: Number(r.receitas), total: Number(r.total) }))
}

/** Tira tudo o que entrou no lote, inclusive o que foi editado depois. Devolve quantos saíram. */
export async function desfazerImportacao(userId: string, lote: string): Promise<number> {
  const [g]: any = await pool.query('DELETE FROM expenses WHERE user_id = ? AND import_batch = ?', [userId, lote])
  const [r]: any = await pool.query('DELETE FROM incomes WHERE user_id = ? AND import_batch = ?', [userId, lote])
  return g.affectedRows + r.affectedRows
}
