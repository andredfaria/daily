import pool from '../db'
import { registrarAtividade } from './activityLog'
import { getTodaySaoPaulo } from './checklistDispatcher'
import { claimMessage, releaseMessageClaimIfUndelivered } from './messageClaim'
import { sendWhatsAppText } from './waha'
import { lerListaJson } from './whatsappCommands'
import { textoLembreteChecklist } from './checklistReminderTexto'

/**
 * Lembrete do que falta no checklist, na hora escolhida em
 * checklists.reminder_hour. Só sai para checklist que foi enviado hoje e ainda
 * tem meta sem marcar; no máximo um por checklist por dia.
 */
export async function enviarLembretesDeChecklist(hora: number): Promise<void> {
  const hoje = getTodaySaoPaulo()
  const [rows]: any = await pool.query(
    `SELECT c.id, c.name, c.user_id, u.whatsapp_number, p.selected_options, p.poll_items
       FROM checklists c
       JOIN users u ON u.id = c.user_id
       JOIN checklist_daily_polls p ON p.checklist_id = c.id AND p.poll_date = ?
      WHERE c.reminder_hour = ? AND c.is_active = 1
        AND u.is_active = 1 AND u.whatsapp_alerts_enabled = 1 AND u.whatsapp_number IS NOT NULL`,
    [hoje, hora],
  )

  for (const r of rows) {
    const texto = textoLembreteChecklist(r.name || 'Checklist', lerListaJson(r.poll_items), lerListaJson(r.selected_options))
    if (!texto) continue

    const refKey = `${r.id}:${hoje}`
    try {
      if (!await claimMessage(r.user_id, 'checklist_reminder', refKey)) continue
      try {
        await sendWhatsAppText(r.whatsapp_number, texto, { userId: r.user_id, tipo: 'lembrete_checklist' })
      } catch (err) {
        await releaseMessageClaimIfUndelivered(r.user_id, 'checklist_reminder', refKey, err)
        throw err
      }
    } catch (err: any) {
      // Um usuário com erro não impede o lembrete dos outros.
      console.error(`[checklistReminder] erro no checklist ${r.id}:`, err.message)
      void registrarAtividade({ userId: r.user_id, kind: 'erro_tick', status: 'falha', ref: 'lembrete_checklist', error: err.message, meta: { checklist_id: r.id } })
    }
  }
}
