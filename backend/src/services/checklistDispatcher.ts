import pool from '../db'
import { registrarAtividade } from './activityLog'
import { sendWhatsAppPoll, sendWhatsAppText, WhatsAppNumberNotFoundError } from './waha'
import { nextMissState, buildInactivityMessage, INACTIVITY_THRESHOLD } from './checklistInactivity'
import { registrarEnvio } from './checklistDia'
import { getDayOfWeekSaoPaulo, horaDoItem, itensAtivosNoDia, itensParaEnviar, modoDeEnvio, periodoDaHora } from './checklistRecurrence'
import { claimMessage, releaseMessageClaim, releaseMessageClaimIfUndelivered } from './messageClaim'
import { agruparPor, emParalelo } from './concorrencia'
import { relogioSP } from './datas'
import { lerListaJson } from './whatsappCommands'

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

export interface OpcoesDeEnvio {
  /** Reenvio pedido pela pessoa: apaga o registro do dia e manda todas as metas de hoje. */
  force?: boolean
  /** Horário do agendador. Sem ele (retomar, enviar agora), vão as que já deveriam ter saído. */
  hora?: number
}

export interface ResultadoDoEnvio {
  enviadas: number
  /** Por que nada saiu, em uma frase que a tela pode mostrar. */
  motivo: string | null
}

/** Envia as metas da vez. Lança quando o WhatsApp recusa ou não responde. */
export async function sendDailyPoll(checklistId: string, userId: string, opts: OpcoesDeEnvio = {}): Promise<ResultadoDoEnvio> {
  const ignorar = (error: string): ResultadoDoEnvio => {
    console.log(`[checklistDispatcher] checklist ${checklistId} não enviado: ${error}`)
    void registrarAtividade({ userId, kind: 'msg_enviada', status: 'ignorado', ref: 'checklist', error, meta: { checklist_id: checklistId } })
    return { enviadas: 0, motivo: error }
  }

  const [checklistRows]: any = await pool.query(
    `SELECT c.id, c.name, c.send_time, c.recurrence_type, c.recurrence_days, u.whatsapp_number
       FROM checklists c
       JOIN users u ON u.id = c.user_id
      WHERE c.id = ? AND c.is_active = 1 AND u.is_active = 1`,
    [checklistId],
  )
  if (!checklistRows.length) return ignorar('O checklist está pausado')

  const checklist = checklistRows[0]
  const today = getTodaySaoPaulo()
  const agora = relogioSP(new Date()).hora

  const [itemRows]: any = await pool.query(
    'SELECT text, recurrence_type, recurrence_days, send_hour FROM checklist_items WHERE checklist_id = ? ORDER BY sort_order ASC',
    [checklistId],
  )
  const ativos = itensAtivosNoDia<{ text: string; send_hour: number | null }>(itemRows, checklist, getDayOfWeekSaoPaulo())
  // Sem nenhuma meta ativa hoje não há o que explicar com "já foi enviado".
  if (ativos.length === 0) {
    if (opts.force) throw new EnqueteIndisponivelError()
    return ignorar('Nenhuma meta está ativa hoje')
  }

  const [[doDia]]: any = await pool.query(
    'SELECT poll_items FROM checklist_daily_polls WHERE checklist_id = ? AND poll_date = ?',
    [checklistId, today],
  )
  // Cada meta sai uma vez por dia. O texto é o que liga voto, estatística e marcação.
  const jaEnviados = !doDia ? [] : doDia.poll_items == null ? itemRows.map((i: any) => i.text) : lerListaJson(doDia.poll_items)
  const daVez = opts.force
    ? ativos
    : itensParaEnviar(ativos, jaEnviados, checklist.send_time, Number(agora.slice(0, 2)), opts.hora)
  if (daVez.length === 0) return ignorar('As metas deste horário já foram enviadas ou marcadas')

  if (opts.force) {
    // Force é reenvio manual e explícito: apaga o registro do dia (com as
    // enquetes dele). Duplicar aqui é decisão de quem clicou, não acidente do agendador.
    await pool.query('DELETE FROM checklist_daily_polls WHERE checklist_id = ? AND poll_date = ?', [checklistId, today])
  } else if (!doDia && await applyInactivityCheck(checklistId, userId, today)) {
    // A trava de inatividade só é avaliada no primeiro envio natural do dia:
    // com dois horários, ou um clique em "enviar agora", contaria duas vezes.
    return { enviadas: 0, motivo: 'O checklist foi pausado depois de 3 dias sem resposta' }
  }

  const phone = checklist.whatsapp_number
  if (!phone || phone.replace(/\D/g, '').length < 10) return ignorar('O usuário está sem um número de WhatsApp válido')

  // O registro do dia só entra depois do envio, então ele protege o dado mas não
  // a mensagem: várias instâncias passariam pela conferência acima e todas
  // enviariam. Pedido pelo app usa a hora do clique, para uma falha indefinida
  // da manhã não impedir a pessoa de mandar de novo.
  const refKey = `${checklistId}:${today}:${opts.hora ?? agora.replace(':', '')}`
  if (opts.force) await releaseMessageClaim(userId, 'checklist_poll', refKey)
  if (!await claimMessage(userId, 'checklist_poll', refKey)) return ignorar('Este envio já está em andamento')

  const metas = daVez.map((i) => i.text)
  // Com mais de um horário, o nome diz de qual enquete se trata.
  const variosHorarios = new Set(ativos.map((i) => horaDoItem(i, checklist.send_time))).size > 1
  const nome = (checklist.name || 'Checklist Diário') +
    (variosHorarios && !opts.force ? ` (${periodoDaHora(horaDoItem(daVez[0], checklist.send_time))})` : '')

  let wahaPollId: string | null = null
  try {
    // O WhatsApp exige 2 opções para enquete: meta única vai por texto.
    if (modoDeEnvio(metas.length) === 'texto') {
      await sendWhatsAppText(
        phone,
        `📋 *${nome}*\n\nAgora é só 1 meta:\n• ${metas[0]}\n\nMarque pelo app ou responda:\n/marcar ${metas[0]}`,
        { userId, tipo: 'checklist_texto' },
      )
    } else {
      wahaPollId = (await sendWhatsAppPoll(phone, nome, metas, { userId, tipo: 'enquete' })).id
    }
  } catch (err) {
    await releaseMessageClaimIfUndelivered(userId, 'checklist_poll', refKey, err)
    throw err
  }

  await registrarEnvio(checklistId, userId, today, metas, wahaPollId)
  console.log(`[checklistDispatcher] ${metas.length} meta(s) do checklist ${checklistId} enviada(s)`)
  return { enviadas: metas.length, motivo: null }
}

export async function sendPollsForHour(hour: number, concorrencia = 1): Promise<void> {
  try {
    // Quem decide se há envio hoje são os dias de cada meta; aqui basta haver
    // alguma com este horário, próprio ou do checklist.
    const [rows]: any = await pool.query(
      `SELECT c.id, c.user_id
         FROM checklists c
         JOIN users u ON u.id = c.user_id
        WHERE c.is_active = 1 AND u.is_active = 1 AND u.whatsapp_alerts_enabled = 1
          AND EXISTS (SELECT 1 FROM checklist_items i WHERE i.checklist_id = c.id AND COALESCE(i.send_hour, c.send_time) = ?)`,
      [hour],
    )

    if (!rows.length) {
      console.log(`[checklistDispatcher] nenhum checklist para enviar às ${hour}h`)
      return
    }

    console.log(`[checklistDispatcher] ${rows.length} checklist(s) para avaliar às ${hour}h`)

    // Usuários em paralelo; os checklists de um mesmo usuário, em sequência.
    await emParalelo(agruparPor<any>(rows, (r) => r.user_id), concorrencia, async (doUsuario) => {
      for (const row of doUsuario) {
        try {
          await sendDailyPoll(row.id, row.user_id, { hora: hour })
        } catch (err: any) {
          console.error(`[checklistDispatcher] erro checklist ${row.id}:`, err.message)
          // Número fora do WhatsApp já entra no log como falha de envio, todo dia.
          if (err instanceof WhatsAppNumberNotFoundError) continue
          void registrarAtividade({ userId: row.user_id, kind: 'erro_tick', status: 'falha', ref: 'checklistDispatcher', error: err.message, meta: { checklist_id: row.id } })
        }
      }
    })
  } catch (err: any) {
    console.error('[checklistDispatcher] erro no sendPollsForHour:', err.message)
  }
}
