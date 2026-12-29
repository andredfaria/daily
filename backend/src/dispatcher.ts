// backend/src/dispatcher.ts
import pool from './db'
import axios from 'axios'
import { materializeForUser } from './services/notificationMaterializer'
import { registrarAtividade } from './services/activityLog'
import { sendWhatsAppText, WhatsAppNumberNotFoundError } from './services/waha'
import { decryptPix } from './services/pixCrypto'
import { COM_DONO, contaVisivel, nomeDaConta } from './services/contaVisivel'
import { lembreteDevePular, mensagemDoLembrete } from './services/lembreteConta'
import { isDeliveryRuledOut } from './services/messageClaim'
import { esperaDaTentativa } from './services/filaReenvio'

function wahaClient() {
  return axios.create({
    baseURL: process.env.WAHA_URL || 'http://localhost:3000',
    headers: {
      'X-Api-Key': process.env.WAHA_API_KEY || '',
      'Content-Type': 'application/json',
    },
    timeout: 10000,
  })
}

function getTodayStringBRT(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date())
  const p: Record<string, string> = {}
  parts.forEach(({ type, value }) => { p[type] = value })
  return `${p.year}-${p.month}-${p.day}`
}

// Falha antes de chamar o WhatsApp: o lembrete é marcado 'failed' sem passar
// por sendWhatsAppText, então o log de envio não o veria.
function registrarFalhaLembrete(userId: string, tipo: string, motivo: string, meta: Record<string, unknown>): void {
  void registrarAtividade({ userId, kind: 'msg_enviada', status: 'falha', ref: tipo, error: motivo, meta })
}

// Marca a falha e, quando a não-entrega é certa, deixa a hora da próxima
// tentativa (processarReenvioDeLembretes, no tick de minuto).
async function marcarFalha(notifId: string, detail: string, jaTentadas: number, reenviavel: boolean): Promise<void> {
  const espera = reenviavel ? esperaDaTentativa(jaTentadas) : null
  await pool.query(
    `UPDATE notifications
        SET status = 'failed', error_detail = ?, next_attempt_at = IF(? IS NULL, NULL, NOW() + INTERVAL ? MINUTE)
      WHERE id = ?`,
    [detail, espera, espera ?? 0, notifId]
  )
}

export async function sendSingleNotification(
  notifId: string,
  tipo = 'lembrete_conta',
): Promise<'sent' | 'failed' | 'skipped'> {
  // Claim atômico — só prossegue se conseguir mudar de 'scheduled' para 'processing'
  const [claimResult]: any = await pool.query(
    `UPDATE notifications SET status = 'processing' WHERE id = ? AND status = 'scheduled'`,
    [notifId]
  )
  if (claimResult.affectedRows === 0) {
    // Outra instância já pegou ou a notificação não existe mais em 'scheduled'
    const [check]: any = await pool.query(`SELECT status FROM notifications WHERE id = ?`, [notifId])
    const currentStatus = check[0]?.status
    // Sem userId aqui (a consulta do usuário vem depois): o evento fica sem dono.
    void registrarAtividade({
      kind: 'msg_enviada',
      status: 'ignorado',
      ref: tipo,
      error: `notificação já em '${currentStatus ?? 'inexistente'}' (outra instância ou já tratada)`,
      meta: { notification_id: notifId },
    })
    if (currentStatus === 'sent' || currentStatus === 'skipped') return 'skipped'
    // Em processamento por outro worker ou status inesperado — evita duplicata
    return 'skipped'
  }

  const [notifRows]: any = await pool.query(
    `SELECT n.id, n.bill_occurrence_id, n.type, n.attempts,
            o.due_date, o.amount, o.amount_is_actual, o.paid_at,
            ${nomeDaConta('n.user_id')} AS bill_name, b.is_active AS bill_is_active, b.is_fixed AS bill_is_fixed,
            IFNULL(${contaVisivel('n.user_id')}, 0) AS visivel,
            n.user_id, u.whatsapp_number, u.whatsapp_alerts_enabled,
            pm.type AS pm_type, pm.pix_key_type, pm.pix_key, pm.pix_beneficiary, pm.boleto_code
     FROM notifications n
     JOIN bill_occurrences o ON o.id = n.bill_occurrence_id
     JOIN bills b ON b.id = o.bill_id
     JOIN users u ON u.id = n.user_id
     ${COM_DONO}
     LEFT JOIN payment_methods pm ON pm.bill_id = b.id AND pm.is_primary = 1
     WHERE n.id = ?`,
    [notifId]
  )

  if (!notifRows.length) throw new Error(`Notificação ${notifId} não encontrada`)
  const notif = notifRows[0]

  // Conta desativada, vencimento já pago ou conta que deixou de ser
  // compartilhada, inclusive depois de o lembrete entrar na fila: não envia.
  if (lembreteDevePular(notif)) {
    void registrarAtividade({
      userId: notif.user_id,
      kind: 'msg_enviada',
      status: 'ignorado',
      ref: tipo,
      detail: notif.bill_name,
      error: notif.paid_at ? 'conta já paga' : notif.bill_is_active ? 'conta deixou de ser compartilhada' : 'conta desativada',
      meta: { notification_id: notifId },
    })
    await pool.query(`UPDATE notifications SET status='skipped' WHERE id=?`, [notifId])
    return 'skipped'
  }

  if (!notif.whatsapp_number) {
    const detail = 'Nenhum usuário com WhatsApp configurado'
    registrarFalhaLembrete(notif.user_id, tipo, detail, { notification_id: notifId })
    await marcarFalha(notifId, detail, notif.attempts, false)
    return 'failed'
  }
  if (!notif.whatsapp_alerts_enabled) {
    void registrarAtividade({
      userId: notif.user_id,
      kind: 'msg_enviada',
      status: 'ignorado',
      ref: tipo,
      detail: notif.bill_name,
      error: 'alertas de WhatsApp desligados',
      meta: { notification_id: notifId },
    })
    await pool.query(`UPDATE notifications SET status='skipped' WHERE id=?`, [notifId])
    return 'skipped'
  }

  const digits = notif.whatsapp_number.replace(/\D/g, '')
  if (digits.length < 10) {
    const detail = `Número WhatsApp inválido: ${notif.whatsapp_number}`
    registrarFalhaLembrete(notif.user_id, tipo, detail, { notification_id: notifId })
    await marcarFalha(notifId, detail, notif.attempts, false)
    return 'failed'
  }

  const session = process.env.WAHA_SESSION || 'default'
  try {
    const { data: sessionData } = await wahaClient().get(`/api/sessions/${session}`)
    if (sessionData.status !== 'WORKING') {
      const detail = `Sessão WAHA inativa: ${sessionData.status}`
      registrarFalhaLembrete(notif.user_id, tipo, detail, { notification_id: notifId })
      await marcarFalha(notifId, detail, notif.attempts, true)
      return 'failed'
    }
  } catch (err: any) {
    // Falhou na checagem, antes de pedir o envio: a mensagem com certeza não saiu.
    const detail = `Erro ao verificar sessão WAHA: ${err.message}`
    registrarFalhaLembrete(notif.user_id, tipo, detail, { notification_id: notifId })
    await marcarFalha(notifId, detail, notif.attempts, true)
    return 'failed'
  }

  const messageBody = mensagemDoLembrete({ ...notif, pix_key: decryptPix(notif.pix_key) }, getTodayStringBRT())

  try {
    const { id: wahaMessageId } = await sendWhatsAppText(notif.whatsapp_number, messageBody, {
      userId: notif.user_id,
      tipo,
    })
    await pool.query(
      `UPDATE notifications SET status='sent', sent_at=NOW(), waha_message_id=?, message_body=?, error_detail=NULL, next_attempt_at=NULL WHERE id=?`,
      [wahaMessageId, messageBody, notifId]
    )
    console.log(`[dispatcher] ✓ enviado: ${notif.bill_name} (${notifId})`)
    return 'sent'
  } catch (err: any) {
    const detail = err instanceof WhatsAppNumberNotFoundError
      ? err.message
      : (err.response?.data?.exception?.message ?? err.response?.data?.message ?? err.response?.data?.error ?? err.message)
    console.error(`[dispatcher] ✗ falha: ${notif.bill_name} (${notifId}):`, detail)
    // Timeout e 5xx podem ter entregado: só reenvia quando a não-entrega é certa.
    const reenviavel = isDeliveryRuledOut(err) && !(err instanceof WhatsAppNumberNotFoundError)
    await marcarFalha(notifId, detail, notif.attempts, reenviavel)
    return 'failed'
  }
}

export async function runDispatchForUser(userId: string): Promise<{ sent: number; failed: number; skipped: number }> {
  const stats = { sent: 0, failed: 0, skipped: 0 }
  const hoje = getTodayStringBRT()

  const [userRows]: any = await pool.query(
    'SELECT whatsapp_number, whatsapp_alerts_enabled FROM users WHERE id = ?',
    [userId]
  )
  if (!userRows.length || !userRows[0].whatsapp_number) {
    console.warn(`[dispatcher] usuário ${userId} sem WhatsApp configurado, abortando`)
    return stats
  }
  if (!userRows[0].whatsapp_alerts_enabled) {
    console.log(`[dispatcher] alertas desabilitados para usuário ${userId}, abortando`)
    return stats
  }

  const session = process.env.WAHA_SESSION || 'default'
  try {
    const { data: sessionData } = await wahaClient().get(`/api/sessions/${session}`)
    if (sessionData.status !== 'WORKING') {
      console.warn('[dispatcher] sessão WAHA não está ativa:', sessionData.status)
      const [updateResult]: any = await pool.query(
        `UPDATE notifications
            SET status='failed', error_detail='Sessão WAHA inativa',
                next_attempt_at = NOW() + INTERVAL ${esperaDaTentativa(0)} MINUTE
          WHERE user_id = ? AND status IN ('scheduled', 'processing') AND scheduled_for = ?`,
        [userId, hoje]
      )
      stats.failed = updateResult.affectedRows ?? 0
      if (stats.failed > 0) registrarFalhaLembrete(userId, 'lembrete_conta', 'Sessão WAHA inativa', { notificacoes: stats.failed })
      return stats
    }
  } catch (err: any) {
    console.error('[dispatcher] erro ao verificar sessão WAHA:', err.message)
    const [updateResult]: any = await pool.query(
      `UPDATE notifications
          SET status='failed', error_detail=?,
              next_attempt_at = NOW() + INTERVAL ${esperaDaTentativa(0)} MINUTE
        WHERE user_id = ? AND status IN ('scheduled', 'processing') AND scheduled_for = ?`,
      [`Erro ao verificar sessão WAHA: ${err.message}`, userId, hoje]
    )
    stats.failed = updateResult.affectedRows ?? 0
    if (stats.failed > 0) registrarFalhaLembrete(userId, 'lembrete_conta', `Erro ao verificar sessão WAHA: ${err.message}`, { notificacoes: stats.failed })
    return stats
  }

  const [notifications]: any = await pool.query(
    `SELECT id FROM notifications
      WHERE user_id = ? AND status IN ('scheduled', 'processing') AND scheduled_for = ?`,
    [userId, hoje]
  )

  if (!notifications.length) {
    console.log(`[dispatcher] nenhuma notificação agendada para hoje (usuário ${userId})`)
    return stats
  }

  console.log(`[dispatcher] ${notifications.length} notificação(ões) para processar (usuário ${userId})`)

  for (const { id } of notifications) {
    const result = await sendSingleNotification(id)
    stats[result]++
  }

  console.log(`[dispatcher] concluído — enviadas: ${stats.sent}, falhas: ${stats.failed}, ignoradas: ${stats.skipped}`)
  return stats
}

export async function runDispatch(): Promise<{ sent: number; failed: number; skipped: number }> {
  const totals = { sent: 0, failed: 0, skipped: 0 }

  const [users]: any = await pool.query(
    'SELECT id FROM users WHERE whatsapp_alerts_enabled = 1 AND is_active = 1 AND whatsapp_number IS NOT NULL'
  )

  if (!users.length) {
    console.log('[dispatcher] nenhum usuário com alertas habilitados')
    return totals
  }

  const today = getTodayStringBRT()
  for (const { id: userId } of users) {
    try {
      await materializeForUser(userId, today)
      const stats = await runDispatchForUser(userId)
      totals.sent += stats.sent
      totals.failed += stats.failed
      totals.skipped += stats.skipped
    } catch (err: any) {
      console.error(`[dispatcher] erro ao processar usuário ${userId}:`, err.message)
      void registrarAtividade({ userId, kind: 'erro_tick', status: 'falha', ref: 'dispatcher', error: err.message })
    }
  }

  return totals
}
