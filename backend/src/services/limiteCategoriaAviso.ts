import pool from '../db'
import { formatDateSaoPaulo } from './assetMath'
import { carregarCategorias } from './expenseCategoryStore'
import { UsoDaCategoria, nivelDoAviso, textoAvisoCategorias } from './limiteCategoria'
import { ClaimKind, claimKeyMes, claimMessage, isDeliveryRuledOut, releaseMessageClaim } from './messageClaim'
import { ultimoDiaDoMes } from './orcamentoGastos'
import { sendWhatsAppText } from './waha'

/** Uso do mês das categorias que têm limite; com `so`, apenas a dela. */
export async function usoDasCategorias(userId: string, hoje: string, so?: string): Promise<UsoDaCategoria[]> {
  const comLimite = (await carregarCategorias(userId)).filter((c) => c.limite != null && (!so || c.key === so))
  if (comLimite.length === 0) return []
  const [rows]: any = await pool.query(
    'SELECT category, SUM(amount) AS total FROM expenses WHERE user_id = ? AND spent_on BETWEEN ? AND ? GROUP BY category',
    [userId, `${hoje.slice(0, 7)}-01`, ultimoDiaDoMes(hoje)],
  )
  const totais = new Map<string, number>(rows.map((r: any) => [r.category, Number(r.total)]))
  return comLimite.map((c) => ({ key: c.key, nome: c.nome, total: totais.get(c.key) ?? 0, limite: c.limite! }))
}

/** Tick das 9h: avisa uma vez por mês em 80% e uma ao passar de 100%, por categoria. */
export async function avisarLimitesDeCategoria(userId: string, numero: string): Promise<void> {
  const mes = claimKeyMes()
  const travas: Array<[ClaimKind, string]> = []
  const estouradas: UsoDaCategoria[] = []
  const perto: UsoDaCategoria[] = []
  for (const uso of await usoDasCategorias(userId, formatDateSaoPaulo(new Date()))) {
    const nivel = nivelDoAviso(uso)
    if (!nivel) continue
    const kind: ClaimKind = nivel === 'estourou' ? 'category_budget_alert' : 'category_budget_warning'
    const refKey = `${mes}:${uso.key}`
    if (!await claimMessage(userId, kind, refKey)) continue
    travas.push([kind, refKey])
    ;(nivel === 'estourou' ? estouradas : perto).push(uso)
  }
  if (travas.length === 0) return

  try {
    await sendWhatsAppText(numero, textoAvisoCategorias(estouradas, perto), { userId, tipo: 'alerta_orcamento' })
  } catch (err) {
    if (isDeliveryRuledOut(err)) for (const [kind, refKey] of travas) await releaseMessageClaim(userId, kind, refKey)
    throw err
  }
}
