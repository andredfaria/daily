import pool from '../db'
import { registrarAtividade } from './activityLog'
import { formatDateSaoPaulo } from './assetMath'
import { checkAssetAlerts } from './assetAlertService'
import { syncUserAssets } from './assetQuoteSync'
import { checkBudgetAlert } from './budgetAlertService'
import { checkCategoryBudgets } from './orcamentoCategoriaStore'
import { sendDailyPoll } from './checklistDispatcher'
import { lembrarDoChecklist } from './checklistReminder'
import { enviarLembrete } from './lembretes'
import { MAX_TENTATIVAS } from './filaReenvio'
import type { ClaimKind } from './messageClaim'
import { sendMonthlySummary, sendWeeklySummary } from './summaryService'
import { sendSingleNotification } from '../dispatcher'

/**
 * Como refazer cada mensagem da fila. Todas passam de novo por claimMessage,
 * então duas instâncias (ou a fila e o agendador) não enviam em dobro.
 */
const REFAZER: Partial<Record<ClaimKind, (userId: string, refKey: string) => Promise<unknown>>> = {
  weekly_summary: (userId) => sendWeeklySummary(userId),
  monthly_summary: (userId) => sendMonthlySummary(userId),
  expense_budget_alert: (userId) => checkBudgetAlert(userId),
  expense_budget_warning: (userId) => checkBudgetAlert(userId),
  category_budget_warning: (userId) => checkCategoryBudgets(userId),
  category_budget_alert: (userId) => checkCategoryBudgets(userId),
  asset_alert: async (userId) => checkAssetAlerts(userId, await syncUserAssets(userId)),
  // refKey da enquete é "checklistId:data:hora"; pedida pelo app, a hora vem como HHMM.
  checklist_poll: async (userId, refKey) => {
    const [id, , hora] = refKey.split(':')
    await sendDailyPoll(id, userId, hora?.length <= 2 ? { hora: Number(hora) } : {})
  },
  // refKey do lembrete do que falta é "checklistId:data".
  checklist_reminder: (_userId, refKey) => lembrarDoChecklist(refKey.split(':')[0]),
  reminder: (userId, refKey) => enviarLembrete(userId, refKey),
}

interface ItemDaFila {
  id: number
  user_id: string
  kind: ClaimKind
  ref_key: string
  attempts: number
  expires_on: string
}

/** Refaz as mensagens cuja hora chegou. Devolve quantas foram tentadas. */
export async function processarReenvios(): Promise<number> {
  const hoje = formatDateSaoPaulo(new Date())
  const [itens]: any = await pool.query(
    `SELECT id, user_id, kind, ref_key, attempts, DATE_FORMAT(expires_on, '%Y-%m-%d') AS expires_on
       FROM message_retries WHERE next_attempt_at <= NOW() ORDER BY next_attempt_at LIMIT 100`,
  )

  let tentadas = 0
  for (const item of itens as ItemDaFila[]) {
    const refazer = REFAZER[item.kind]
    const venceu = item.expires_on < hoje || item.attempts >= MAX_TENTATIVAS
    if (!refazer || venceu) {
      await pool.query('DELETE FROM message_retries WHERE id = ?', [item.id])
      void registrarAtividade({
        userId: item.user_id, kind: 'msg_enviada', status: 'falha', ref: item.kind,
        error: `reenvio encerrado após ${item.attempts} tentativa(s)`,
      })
      continue
    }

    // Tira a linha da vista das outras instâncias por 10 min; se este processo
    // morrer no meio, ela volta sozinha e a trava de envio evita a duplicata.
    const [pego]: any = await pool.query(
      `UPDATE message_retries
          SET attempts = attempts + 1, requeued = 0, next_attempt_at = NOW() + INTERVAL 10 MINUTE
        WHERE id = ? AND next_attempt_at <= NOW()`,
      [item.id],
    )
    if (pego.affectedRows === 0) continue

    tentadas++
    try {
      await refazer(item.user_id, item.ref_key)
    } catch (err: any) {
      console.error(`[reenvio] ${item.kind} de ${item.user_id} falhou de novo:`, err.message)
    }
    // Falhou de novo = releaseMessageClaimIfUndelivered marcou requeued. Senão,
    // saiu (ou deixou de ser preciso) e a linha não serve mais.
    await pool.query('DELETE FROM message_retries WHERE id = ? AND requeued = 0', [item.id])
  }
  return tentadas
}

/** Mesmo princípio para os lembretes de conta, que têm a própria tabela. */
export async function processarReenvioDeLembretes(): Promise<number> {
  const [rows]: any = await pool.query(
    `SELECT id FROM notifications
      WHERE status = 'failed' AND next_attempt_at <= NOW() AND scheduled_for = ?
      ORDER BY next_attempt_at LIMIT 100`,
    [formatDateSaoPaulo(new Date())],
  )
  let tentadas = 0
  for (const { id } of rows) {
    const [pego]: any = await pool.query(
      `UPDATE notifications SET status = 'scheduled', attempts = attempts + 1, next_attempt_at = NULL
        WHERE id = ? AND status = 'failed' AND next_attempt_at IS NOT NULL`,
      [id],
    )
    if (pego.affectedRows === 0) continue
    tentadas++
    await sendSingleNotification(id).catch((err: any) =>
      console.error(`[reenvio] lembrete ${id} falhou de novo:`, err.message))
  }
  return tentadas
}
