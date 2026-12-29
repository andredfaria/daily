import pool from '../db'
import { formatDateSaoPaulo } from './assetMath'
import { ultimoDiaDoMes } from './datas'
import { ErroHttp } from './erroPublico'
import { nomeCategoria } from './expenseCategories'
import { carregarCategorias } from './expenseCategoryStore'
import { claimMessage, releaseMessageClaimIfUndelivered } from './messageClaim'
import {
  OrcamentoCategoria, chaveDoAviso, montarOrcamento, nivelDoOrcamento, textoAlertaCategorias,
} from './orcamentoCategoria'
import { sendWhatsAppText } from './waha'

/** Limites do usuário com o gasto de cada categoria no mês. */
export async function orcamentosDoMes(userId: string, mes: string): Promise<OrcamentoCategoria[]> {
  const [rows]: any = await pool.query(
    `SELECT o.category, o.amount AS limite, COALESCE(SUM(e.amount), 0) AS gasto
       FROM category_budgets o
       LEFT JOIN expenses e ON e.user_id = o.user_id AND e.category = o.category AND e.spent_on BETWEEN ? AND ?
      WHERE o.user_id = ?
      GROUP BY o.category, o.amount`,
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
            (SELECT amount FROM category_budgets WHERE user_id = ? AND category = ?) AS limite`,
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
    `INSERT INTO category_budgets (user_id, category, amount) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE amount = VALUES(amount)`,
    [userId, category, amount],
  )
}

/** Trava o nível alcançado e os abaixo dele. true = o nível atual ainda não tinha sido avisado. */
async function reservarAviso(userId: string, mes: string, o: OrcamentoCategoria): Promise<boolean> {
  const nivel = nivelDoOrcamento(o)
  if (nivel === 0) return false
  // Pulou de 70% para 110%: só o aviso de 100% sai, e o de 80% não vem depois.
  if (nivel === 100) await claimMessage(userId, 'category_budget_alert', chaveDoAviso(mes, o.category, 80))
  return claimMessage(userId, 'category_budget_alert', chaveDoAviso(mes, o.category, nivel))
}

/** A resposta do /gasto já contou: o agendador não repete o mesmo nível. */
export async function marcarComoAvisado(userId: string, mes: string, o: OrcamentoCategoria): Promise<void> {
  await reservarAviso(userId, mes, o)
}

/** Uma mensagem com todas as categorias que passaram de 80% ou 100% desde o último aviso. */
export async function checkCategoryBudgets(userId: string): Promise<void> {
  const [[user]]: any = await pool.query(
    'SELECT whatsapp_number FROM users WHERE id = ? AND is_active = 1 AND whatsapp_alerts_enabled = 1',
    [userId],
  )
  if (!user?.whatsapp_number) return

  const mes = formatDateSaoPaulo(new Date()).slice(0, 7)
  const novos: OrcamentoCategoria[] = []
  for (const o of await orcamentosDoMes(userId, mes)) {
    if (await reservarAviso(userId, mes, o)) novos.push(o)
  }
  if (novos.length === 0) return

  const categorias = await carregarCategorias(userId)
  try {
    await sendWhatsAppText(
      user.whatsapp_number,
      textoAlertaCategorias(novos, (key) => nomeCategoria(key, categorias)),
      { userId, tipo: 'alerta_categoria' },
    )
  } catch (err) {
    for (const o of novos) {
      await releaseMessageClaimIfUndelivered(userId, 'category_budget_alert', chaveDoAviso(mes, o.category, nivelDoOrcamento(o)), err)
    }
    throw err
  }
}
