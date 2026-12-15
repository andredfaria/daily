import { v4 as uuidv4 } from 'uuid'
import pool from '../db'
import { registrarAtividade } from './activityLog'
import { sendWhatsAppPoll, sendWhatsAppText, WhatsAppNumberNotFoundError } from './waha'
import { nextMissState, buildInactivityMessage, INACTIVITY_THRESHOLD } from './checklistInactivity'
import { getDayOfWeekSaoPaulo, itensAtivosNoDia, modoDeEnvio } from './checklistRecurrence'
import { claimMessage, releaseMessageClaim, releaseMessageClaimIfUndelivered } from './messageClaim'

// Sem nenhuma meta ativa não há o que enviar. O envio natural só registra e
// segue; o "Enviar agora" explícito recebe esta mensagem para explicar o motivo.
// (Com 1 meta ativa o dia vai por mensagem de texto, não é erro.)
export class EnqueteIndisponivelError extends Error {
  constructor() {
    super('Nenhuma meta está ativa hoje. Ajuste os dias das metas para receber o checklist.')
    this.name = 'EnqueteIndisponivelError'
  }
}

export function getTodaySaoPaulo(): string {
  // formatToParts garante YYYY-MM-DD independente da versão do ICU/Node
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date())
  const p: Record<string, string> = {}
  parts.forEach(({ type, value }) => { p[type] = value })
  return `${p.year}-${p.month}-${p.day}`
}

// Normaliza um valor de data (Date do mysql2 ou string) para YYYY-MM-DD,
// seguindo o padrão já estabelecido em financialAnalytics.ts (topOcorrencias).
function normalizeDate(value: any): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10)
}

// Verifica o resultado do poll mais recente já encerrado (poll_date < hoje) e
// atualiza o contador de dias seguidos sem resposta. Se o limiar for atingido,
// pausa apenas este checklist e avisa por WhatsApp na hora.
// A pausa não toca users.is_active de propósito: cortar os lembretes de contas
// de quem só parou de votar no checklist desliga a função principal do app.
// Retorna true se o checklist foi travado agora (o envio de hoje deve ser pulado).
async function applyInactivityCheck(checklistId: string, userId: string, today: string): Promise<boolean> {
  const [lastPollRows]: any = await pool.query(
    'SELECT poll_date, completed_count FROM checklist_daily_polls WHERE checklist_id = ? AND poll_date < ? ORDER BY poll_date DESC LIMIT 1',
    [checklistId, today],
  )
  if (!lastPollRows.length) return false

  const [checklistRows]: any = await pool.query(
    'SELECT name, consecutive_misses, last_miss_poll_date FROM checklists WHERE id = ?',
    [checklistId],
  )
  if (!checklistRows.length) return false

  const lastPollDate = normalizeDate(lastPollRows[0].poll_date)
  const lastMissPollDate = checklistRows[0].last_miss_poll_date
    ? normalizeDate(checklistRows[0].last_miss_poll_date)
    : null

  // Esse poll já foi avaliado (reenvio no mesmo dia após falha, ou nenhum
  // poll novo fechou desde a última avaliação) — não conta de novo.
  if (lastMissPollDate === lastPollDate) return false

  const { misses, shouldLock } = nextMissState(
    Number(checklistRows[0].consecutive_misses),
    Number(lastPollRows[0].completed_count),
    INACTIVITY_THRESHOLD,
  )

  await pool.query(
    'UPDATE checklists SET consecutive_misses = ?, last_miss_poll_date = ? WHERE id = ?',
    [misses, lastPollDate, checklistId],
  )

  if (!shouldLock) return false

  await pool.query('UPDATE checklists SET is_active = 0 WHERE id = ?', [checklistId])
  console.log(`[checklistDispatcher] checklist ${checklistId} pausado por inatividade (${misses} dias sem resposta)`)

  const [userRows]: any = await pool.query('SELECT whatsapp_number FROM users WHERE id = ?', [userId])
  const phone = userRows[0]?.whatsapp_number
  if (phone && await claimMessage(userId, 'checklist_inactivity', `${checklistId}:${today}`)) {
    try {
      await sendWhatsAppText(phone, buildInactivityMessage(checklistRows[0].name), {
        userId,
        tipo: 'aviso_pausa_checklist',
      })
    } catch (err: any) {
      // Falhar o aviso não pode desfazer a pausa — o checklist já está pausado
      // e o usuário ainda encontra o botão de reativar na tela. O claim só volta
      // se a mensagem comprovadamente não saiu.
      await releaseMessageClaimIfUndelivered(userId, 'checklist_inactivity', `${checklistId}:${today}`, err)
      console.error(`[checklistDispatcher] erro ao enviar aviso de pausa:`, err.message)
    }
  }

  return true
}

// Retomada manual de um checklist. Zera o contador e marca como já avaliado o
// último poll antes de hoje: com last_miss_poll_date = NULL, o próximo envio
// contaria de novo o poll sem resposta que causou a pausa, e o checklist
// voltaria a pausar depois de só 2 enquetes novas em vez de 3.
export async function retomarChecklist(checklistId: string): Promise<void> {
  await pool.query(
    `UPDATE checklists c
     SET c.is_active = 1,
         c.consecutive_misses = 0,
         c.last_miss_poll_date = (
           SELECT MAX(p.poll_date) FROM checklist_daily_polls p
           WHERE p.checklist_id = c.id AND p.poll_date < ?
         ),
         c.updated_at = NOW()
     WHERE c.id = ?`,
    [getTodaySaoPaulo(), checklistId],
  )
}

// Restaura checklists que foram travados pela regra de inatividade (is_active=0
// com consecutive_misses >= limiar — único jeito de chegar nesse estado hoje) e
// zera os contadores de todos os checklists do usuário, zerando a sequência de
// faltas de cada um.
export async function reactivateUserChecklists(userId: string): Promise<void> {
  await pool.query(
    'UPDATE checklists SET is_active = 1 WHERE user_id = ? AND is_active = 0 AND consecutive_misses >= ?',
    [userId, INACTIVITY_THRESHOLD],
  )
  await pool.query(
    'UPDATE checklists SET consecutive_misses = 0, last_miss_poll_date = NULL WHERE user_id = ?',
    [userId],
  )
}

export async function sendDailyPoll(
  checklistId: string,
  userId: string,
  opts: { force?: boolean } = {},
): Promise<void> {
  try {
    const [checklistRows]: any = await pool.query(
      `SELECT c.id, c.name, c.user_id, c.recurrence_type, c.recurrence_days, u.whatsapp_number
       FROM checklists c
       JOIN users u ON u.id = c.user_id
       WHERE c.id = ? AND c.is_active = 1 AND u.is_active = 1`,
      [checklistId],
    )
    if (!checklistRows.length) {
      console.log(`[checklistDispatcher] checklist ${checklistId} não encontrado ou inativo`)
      return
    }

    const checklist = checklistRows[0]
    const today = getTodaySaoPaulo()

    if (!opts.force) {
      const [existingRows]: any = await pool.query(
        'SELECT id FROM checklist_daily_polls WHERE checklist_id = ? AND poll_date = ?',
        [checklistId, today],
      )
      if (existingRows.length) {
        console.log(`[checklistDispatcher] poll já enviado hoje (checklist ${checklistId})`)
        void registrarAtividade({ userId, kind: 'msg_enviada', status: 'ignorado', ref: 'enquete', error: 'poll de hoje já enviado', meta: { checklist_id: checklistId } })
        return
      }
    }

    // A enquete do dia leva só as metas ativas hoje. O texto é o que liga voto,
    // estatística e marcação, então o poll_items guarda exatamente esta lista.
    const [itemRows]: any = await pool.query(
      `SELECT text, recurrence_type, recurrence_days
         FROM checklist_items
        WHERE checklist_id = ?
        ORDER BY sort_order ASC`,
      [checklistId],
    )
    const ativos = itensAtivosNoDia(itemRows, checklist, getDayOfWeekSaoPaulo())
    // 0 = nada; 1 = mensagem de texto (o WhatsApp não aceita enquete de 1 opção);
    // 2+ = enquete normal.
    const modo = modoDeEnvio(ativos.length)

    if (modo === 'nenhum') {
      const motivo = 'nenhuma meta ativa hoje'
      console.log(`[checklistDispatcher] checklist ${checklistId} não enviado: ${motivo}`)
      void registrarAtividade({ userId, kind: 'msg_enviada', status: 'ignorado', ref: 'checklist', error: motivo, meta: { checklist_id: checklistId } })
      if (opts.force) throw new EnqueteIndisponivelError()
      return
    }

    if (!opts.force) {
      // Avalia a trava de inatividade só na primeira tentativa natural do dia
      // (force=true é reenvio manual/teste e não deve mexer no contador, senão
      // um duplo clique em "enviar agora" incrementaria o contador duas vezes).
      const locked = await applyInactivityCheck(checklistId, userId, today)
      if (locked) return
    } else {
      // Force é reenvio manual e explícito. Precisa limpar o registro do dia E a
      // trava: só apagar o registro deixava o claim da manhã de pé, o envio era
      // barrado logo abaixo e o usuário ficava sem mensagem e sem o poll do dia.
      // Duplicar aqui é decisão de quem clicou, não acidente do agendador.
      await pool.query(
        'DELETE FROM checklist_daily_polls WHERE checklist_id = ? AND poll_date = ?',
        [checklistId, today],
      )
      await releaseMessageClaim(userId, 'checklist_poll', `${checklistId}:${today}`)
    }

    const phone = checklist.whatsapp_number
    if (!phone || phone.replace(/\D/g, '').length < 10) {
      console.log(`[checklistDispatcher] usuário ${userId} sem whatsapp válido`)
      void registrarAtividade({ userId, kind: 'msg_enviada', status: 'ignorado', ref: 'checklist', error: 'usuário sem WhatsApp válido', meta: { checklist_id: checklistId } })
      return
    }

    const pollName = checklist.name || 'Checklist Diário'
    // O INSERT em checklist_daily_polls (com unique key) só acontece depois do
    // envio, então ele protege o dado mas não a mensagem: várias instâncias
    // passam pelo SELECT de "já enviei hoje" e todas enviam. O claim resolve
    // antes de qualquer uma chamar o WAHA.
    if (!await claimMessage(userId, 'checklist_poll', `${checklistId}:${today}`)) {
      console.log(`[checklistDispatcher] envio de ${checklistId} em ${today} já reivindicado por outra instância`)
      void registrarAtividade({ userId, kind: 'msg_enviada', status: 'ignorado', ref: 'checklist', error: 'trava já tomada', meta: { checklist_id: checklistId } })
      return
    }

    // Dia de meta única: o WhatsApp exige 2 opções para enquete, então vai por
    // texto. O registro entra igual (poll_items com a meta), para app, /marcar,
    // /hoje, ranking, sequência e heatmap funcionarem normalmente.
    if (modo === 'texto') {
      const texto = ativos[0].text
      const mensagem =
        `📋 *${pollName}*\n\n` +
        `Hoje a rotina tem só 1 meta:\n• ${texto}\n\n` +
        `Marque pelo app ou responda:\n/marcar ${texto}`
      let enviado: { id: string | null }
      try {
        enviado = await sendWhatsAppText(phone, mensagem, { userId, tipo: 'checklist_texto' })
      } catch (err) {
        await releaseMessageClaimIfUndelivered(userId, 'checklist_poll', `${checklistId}:${today}`, err)
        throw err
      }
      await pool.query(
        `INSERT INTO checklist_daily_polls (id, checklist_id, user_id, poll_date, waha_poll_id, total_count, poll_items, status)
         VALUES (?, ?, ?, ?, NULL, 1, ?, 'sent')`,
        [uuidv4(), checklistId, userId, today, JSON.stringify([texto])],
      )
      console.log(`[checklistDispatcher] mensagem de meta única enviada: ${enviado.id}`)
      return
    }

    const options = ativos.map((r: any) => r.text)
    let result: { id: string | null }
    try {
      result = await sendWhatsAppPoll(phone, pollName, options, { userId, tipo: 'enquete' })
    } catch (err) {
      await releaseMessageClaimIfUndelivered(userId, 'checklist_poll', `${checklistId}:${today}`, err)
      throw err
    }

    const dailyPollId = uuidv4()
    await pool.query(
      `INSERT INTO checklist_daily_polls (id, checklist_id, user_id, poll_date, waha_poll_id, total_count, poll_items, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'sent')`,
      [dailyPollId, checklistId, userId, today, result.id, options.length, JSON.stringify(options)],
    )

    console.log(`[checklistDispatcher] poll enviado com sucesso: ${result.id}`)
  } catch (err: any) {
    if (err instanceof EnqueteIndisponivelError) throw err
    if (err instanceof WhatsAppNumberNotFoundError) {
      console.log(`[checklistDispatcher] número não encontrado no WAHA: ${err.message}`)
      return
    }
    console.error(`[checklistDispatcher] erro ao enviar poll:`, err.message)
    void registrarAtividade({ userId, kind: 'erro_tick', status: 'falha', ref: 'checklistDispatcher', error: err.message, meta: { checklist_id: checklistId } })
  }
}

export async function sendPollsForHour(hour: number): Promise<void> {
  try {
    // Sem gate pelo checklist: os dias padrão viram o default das metas que os
    // herdam, e quem decide se há enquete hoje é a contagem de metas ativas.
    const [rows]: any = await pool.query(
      `SELECT c.id, c.user_id
       FROM checklists c
       JOIN users u ON u.id = c.user_id
       WHERE c.send_time = ? AND c.is_active = 1 AND u.is_active = 1 AND u.whatsapp_alerts_enabled = 1`,
      [hour],
    )

    if (!rows.length) {
      console.log(`[checklistDispatcher] nenhum checklist para enviar às ${hour}h`)
      return
    }

    console.log(`[checklistDispatcher] ${rows.length} checklist(s) para avaliar às ${hour}h`)

    for (const row of rows) {
      try {
        await sendDailyPoll(row.id, row.user_id)
      } catch (err: any) {
        console.error(`[checklistDispatcher] erro checklist ${row.id}:`, err.message)
        void registrarAtividade({ userId: row.user_id, kind: 'erro_tick', status: 'falha', ref: 'checklistDispatcher', error: err.message, meta: { checklist_id: row.id } })
      }
    }
  } catch (err: any) {
    console.error('[checklistDispatcher] erro no sendPollsForHour:', err.message)
  }
}
