import pool from '../db'
import { formatDateSaoPaulo } from './assetMath'
import { ultimoDiaDoMes } from './datas'
import { ErroHttp } from './erroPublico'
import { nomeCategoria } from './expenseCategories'
import { carregarCategorias } from './expenseCategoryStore'
import { UsoDaCategoria, nivelDoAviso, textoAvisoCategorias } from './limiteCategoria'
import { ClaimKind, claimMessage, releaseMessageClaimIfUndelivered } from './messageClaim'
import { OrcamentoCategoria, montarOrcamento } from './orcamentoCategoria'
import { sendWhatsAppText } from './waha'

/** Limites do usuário com o gasto de cada categoria no mês. */
export async function orcamentosDoMes(userId: string, mes: string): Promise<OrcamentoCategoria[]> {
  const [rows]: any = await pool.query(
    `SELECT o.category, o.monthly_limit AS limite, COALESCE(SUM(e.amount), 0) AS gasto
       FROM category_budgets o
       LEFT JOIN expenses e ON e.user_id = o.user_id AND e.category = o.category AND e.spent_on BETWEEN ? AND ?
      WHERE o.user_id = ?
      GROUP BY o.category, o.monthly_limit`,
    [`${mes}-01`, ultimoDiaDoMes(mes), userId],
  )
  return rows
    .map((r: any) => montarOrcamento(r.category, Number(r.limite), Number(r.gasto)))
    .sort((a: OrcamentoCategoria, b: OrcamentoCategoria) => b.pct - a.pct)
}

/** Total da categoria no mês e o limite dela, se houver: o que a confirmação de um gasto mostra. */
export async function situacaoDaCategoria(
  userId: string, category: string, mes: string,
): Promise<{ total: number; orcamento: OrcamentoCategoria | null }> {
  const [[r]]: any = await pool.query(
    `SELECT (SELECT COALESCE(SUM(amount), 0) FROM expenses WHERE user_id = ? AND category = ? AND spent_on BETWEEN ? AND ?) AS total,
            (SELECT monthly_limit FROM category_budgets WHERE user_id = ? AND category = ?) AS limite`,
    [userId, category, `${mes}-01`, ultimoDiaDoMes(mes), userId, category],
  )
  const total = Number(r.total)
  return { total, orcamento: r.limite === null ? null : montarOrcamento(category, Number(r.limite), total) }
}

/** Grava o limite da categoria; null apaga. */
export async function definirOrcamento(userId: string, category: string, amount: number | null): Promise<void> {
  if (amount === null) {
    await pool.query('DELETE FROM category_budgets WHERE user_id = ? AND category = ?', [userId, category])
    return
  }
  if (!(await carregarCategorias(userId)).some((c) => c.key === category)) {
    throw new ErroHttp(404, 'Categoria não encontrada')
  }
  await pool.query(
    `INSERT INTO category_budgets (user_id, category, monthly_limit) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE monthly_limit = VALUES(monthly_limit)`,
    [userId, category, amount],
  )
}

/** Travas do aviso: uma por mês, categoria e nível (o nível é o tipo da trava). */
const KIND = { perto: 'category_budget_warning', estourou: 'category_budget_alert' } as const satisfies Record<string, ClaimKind>
const chaveDoAviso = (mes: string, category: string): string => `${mes}:${category}`

/** Trava o nível alcançado e o abaixo dele; devolve o nível se ele ainda não tinha sido avisado. */
async function reservarAviso(userId: string, mes: string, o: OrcamentoCategoria): Promise<keyof typeof KIND | null> {
  const nivel = nivelDoAviso({ total: o.gasto, limite: o.limite })
  if (!nivel) return null
  const chave = chaveDoAviso(mes, o.category)
  // Pulou de 70% para 110%: só o de estouro sai, e o de 80% não vem depois.
  if (nivel === 'estourou') await claimMessage(userId, KIND.perto, chave)
  return await claimMessage(userId, KIND[nivel], chave) ? nivel : null
}

/** A resposta do /gasto já contou: o agendador não repete o mesmo nível. */
export async function marcarComoAvisado(userId: string, mes: string, o: OrcamentoCategoria): Promise<void> {
  await reservarAviso(userId, mes, o)
}

/** Tick das 9h: uma mensagem com todas as categorias que passaram de 80% ou do limite desde o último aviso. */
export async function checkCategoryBudgets(userId: string): Promise<void> {
  const [[user]]: any = await pool.query(
    'SELECT whatsapp_number FROM users WHERE id = ? AND is_active = 1 AND whatsapp_alerts_enabled = 1',
    [userId],
  )
  if (!user?.whatsapp_number) return

  const mes = formatDateSaoPaulo(new Date()).slice(0, 7)
  const categorias = await carregarCategorias(userId)
  const novos: Record<keyof typeof KIND, UsoDaCategoria[]> = { estourou: [], perto: [] }
  for (const o of await orcamentosDoMes(userId, mes)) {
    const nivel = await reservarAviso(userId, mes, o)
    if (nivel) novos[nivel].push({ key: o.category, nome: nomeCategoria(o.category, categorias), total: o.gasto, limite: o.limite })
  }
  if (novos.estourou.length + novos.perto.length === 0) return

  try {
    await sendWhatsAppText(user.whatsapp_number, textoAvisoCategorias(novos.estourou, novos.perto), { userId, tipo: 'alerta_categoria' })
  } catch (err) {
    for (const nivel of ['estourou', 'perto'] as const) {
      for (const u of novos[nivel]) await releaseMessageClaimIfUndelivered(userId, KIND[nivel], chaveDoAviso(mes, u.key), err)
    }
    throw err
  }
}
