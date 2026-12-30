import pool from '../db'
import { getTodaySaoPaulo } from './checklistDispatcher'
import { emParalelo } from './concorrencia'
import { registrarAtividade } from './activityLog'
import { claimMessage, releaseMessageClaimIfUndelivered } from './messageClaim'
import { sendWhatsAppText } from './waha'
import { lerListaJson } from './whatsappCommands'
import { textoLembreteChecklist } from './checklistReminderTexto'

/**
 * Lembrete do que falta no checklist, na hora escolhida em
 * checklists.reminder_hour. Só sai para checklist que foi enviado hoje e ainda
 * tem meta sem marcar; no máximo um por checklist por dia.
 */
export async function enviarLembretesDeChecklist(hora: number, concorrencia = 1): Promise<void> {
  const [rows]: any = await pool.query('SELECT id, user_id FROM checklists WHERE reminder_hour = ? AND is_active = 1', [hora])
  const falhas = await emParalelo(rows as Array<{ id: string; user_id: string }>, concorrencia, (r) => lembrarDoChecklist(r.id))
  // Um usuário com erro não impede o lembrete dos outros.
  for (const { item, erro } of falhas) {
    console.error(`[checklistReminder] erro no checklist ${item.id}:`, erro.message)
    void registrarAtividade({ userId: item.user_id, kind: 'erro_tick', status: 'falha', ref: 'lembrete_checklist', error: erro.message, meta: { checklist_id: item.id } })
  }
}

/** Um checklist só: também é o que a fila de reenvio chama. */
export async function lembrarDoChecklist(checklistId: string): Promise<void> {
  const hoje = getTodaySaoPaulo()
  const [[r]]: any = await pool.query(
    `SELECT c.name, c.user_id, u.whatsapp_number, p.selected_options, p.poll_items
       FROM checklists c
       JOIN users u ON u.id = c.user_id
       JOIN checklist_daily_polls p ON p.checklist_id = c.id AND p.poll_date = ?
      WHERE c.id = ? AND c.is_active = 1
        AND u.is_active = 1 AND u.whatsapp_alerts_enabled = 1 AND u.whatsapp_number IS NOT NULL`,
    [hoje, checklistId],
  )
  const texto = r && textoLembreteChecklist(r.name || 'Checklist', lerListaJson(r.poll_items), lerListaJson(r.selected_options))
  if (!texto) return

  const refKey = `${checklistId}:${hoje}`
  if (!await claimMessage(r.user_id, 'checklist_reminder', refKey)) return
  try {
    await sendWhatsAppText(r.whatsapp_number, texto, { userId: r.user_id, tipo: 'lembrete_checklist' })
  } catch (err) {
    await releaseMessageClaimIfUndelivered(r.user_id, 'checklist_reminder', refKey, err)
    throw err
  }
}
