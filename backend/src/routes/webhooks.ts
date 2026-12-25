import { Router, Request, Response } from 'express'
import rateLimit from 'express-rate-limit'
import pool from '../db'
import { sendTextToChat } from '../services/waha'
import { assinaturaValida } from '../services/webhookHmac'
import { handleIncomingMessage, handleReaction } from '../services/whatsappCommandHandler'
import { lerListaJson, unirMarcados } from '../services/whatsappCommands'

const router = Router()

const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,  // 1 minuto
  // Todo o tráfego vem do IP do WAHA, e com o evento `message` qualquer
  // conversa no número conta aqui. 100/min deixava um pico de mensagens
  // derrubar votos de checklist com 429; o HMAC é quem barra estranhos.
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Muitas requisições. Tente novamente em breve.' },
})

const HMAC_KEY = process.env.WHATSAPP_HOOK_HMAC_KEY || ''
const IS_PROD = process.env.NODE_ENV === 'production'

function verifyHmac(req: Request): boolean {
  if (!HMAC_KEY) {
    if (IS_PROD) {
      // Bloqueia em produção — configuração inválida
      return false
    }
    console.warn('[webhook] WHATSAPP_HOOK_HMAC_KEY não configurado — pulando verificação (dev)')
    return true
  }
  return assinaturaValida(
    req.rawBody,
    req.headers['x-webhook-hmac'] as string | undefined,
    req.headers['x-webhook-hmac-algorithm'] as string | undefined,
    HMAC_KEY,
  )
}

// POST /api/webhooks/waha-poll
// Recebe do WAHA os eventos poll.vote e poll.vote.failed (checklists) e message
// (comandos por texto) e message.reaction (👍 no lembrete de conta). O nome da rota ficou do tempo em que só havia enquete.
router.post('/waha-poll', webhookLimiter, async (req: Request, res: Response) => {
  try {
    // Mensagem comum não vai para o log: todo texto que o número recebe passa
    // por aqui, e conversa de usuário não é coisa de log.
    if (!String(req.body?.event ?? '').startsWith('message')) {
      console.log('[webhook] payload raw:', JSON.stringify(req.body))
    }
    // Se chave configurada: sempre verificar. Se prod sem chave: bloquear com 500.
    const hmacRequired = !!HMAC_KEY || IS_PROD
    if (hmacRequired && !verifyHmac(req)) {
      if (!HMAC_KEY && IS_PROD) {
        console.error('[webhook] WHATSAPP_HOOK_HMAC_KEY não configurado em produção — rejeitando')
        return res.status(500).json({ error: 'Servidor mal configurado' })
      }
      console.warn('[webhook] HMAC inválido — requisição rejeitada')
      return res.status(401).json({ error: 'HMAC inválido' })
    }

    const event = req.body.event as string | undefined
    const data = req.body.payload || req.body

    if (!event) {
      console.log('[webhook] evento não especificado — payload ignorado')
      return res.status(200).json({ ok: true })
    }

    if (event === 'message') {
      // Responde o WAHA na hora: a resposta do comando consulta banco e
      // cotação, e segurar o webhook por isso só arriscaria uma reentrega.
      res.json({ ok: true })
      handleIncomingMessage(data).catch((err: any) =>
        console.error('[comandos] erro ao responder comando:', err.message),
      )
      return
    }

    if (event === 'message.reaction') {
      res.json({ ok: true })
      handleReaction(data).catch((err: any) =>
        console.error('[comandos] erro ao tratar reação:', err.message),
      )
      return
    }

    if (event === 'poll.vote.failed') {
      console.log('[webhook] poll.vote.failed recebido')
      // RN-Risco-1: tentar reenviar mensagem de apology
      await handlePollVoteFailed(data)
      return res.json({ ok: true })
    }

    if (event !== 'poll.vote') {
      console.log(`[webhook] evento ignorado: ${event}`)
      return res.status(200).json({ ok: true })
    }

    await handlePollVote(data)
    res.json({ ok: true })
  } catch (err: any) {
    console.error('[webhook] erro ao processar:', err.message)
    res.status(500).json({ error: 'Erro interno' })
  }
})

async function handlePollVote(data: any): Promise<void> {
  // GOWS engine: short ID em _data.Message.pollUpdateMessage.pollCreationMessageKey.ID
  // Outros engines: ID completo em poll.id, pollMessageId, pollInfo.msgId, key.id ou id
  const shortId: string | undefined =
    data._data?.Message?.pollUpdateMessage?.pollCreationMessageKey?.ID

  const rawFullId: string | undefined =
    data.poll?.id ??
    data.pollMessageId ??
    data.pollInfo?.msgId ??
    data.key?.id ??
    data.id

  // Normaliza para short ID (último segmento de "true_CHATID_SHORTID")
  const pollMessageId: string | undefined =
    shortId ??
    (rawFullId?.includes('_') ? rawFullId.split('_').pop() : rawFullId)

  // GOWS engine: selectedOptions aninhado em vote.selectedOptions
  const rawOptions: unknown[] =
    Array.isArray(data.vote?.selectedOptions) ? data.vote.selectedOptions :
    Array.isArray(data.selectedOptions) ? data.selectedOptions : []
  const selectedOptions: string[] = rawOptions.map((opt) =>
    typeof opt === 'string' ? opt : ((opt as any)?.name ?? String(opt))
  )

  // GOWS engine: timestamp aninhado em vote.timestamp
  const voteTimestamp: number = Number(data.vote?.timestamp ?? data.timestamp) || Date.now()

  if (!pollMessageId) {
    console.warn('[webhook] poll.vote sem pollMessageId')
    return
  }

  // LIKE com sufixo para tolerar diferença de formato (LID vs c.us) no ID armazenado
  const [rows]: any = await pool.query(
    'SELECT id, checklist_id, total_count, command_marked, last_vote_timestamp, poll_items FROM checklist_daily_polls WHERE waha_poll_id LIKE ?',
    [`%${pollMessageId}`],
  )
  if (!rows.length) {
    console.warn(`[webhook] poll não encontrado: ${pollMessageId}`)
    return
  }

  const poll = rows[0]

  // RN04: concorrência — priorizar timestamp mais recente
  if (poll.last_vote_timestamp && voteTimestamp <= Number(poll.last_vote_timestamp)) {
    console.log(`[webhook] voto ignorado (timestamp ${voteTimestamp} <= ${poll.last_vote_timestamp})`)
    return
  }

  // O que foi marcado por /marcar não está na enquete; sem somar, o voto apagaria.
  // O universo válido é o que foi enviado na enquete (poll_items); NULL é o caso
  // legado, quando todas as metas do checklist entravam.
  const viaComando = lerListaJson(poll.command_marked)
  let marcados = selectedOptions
  if (viaComando.length > 0) {
    const doPoll = poll.poll_items == null ? null : lerListaJson(poll.poll_items)
    let itensValidos: string[]
    if (doPoll) {
      itensValidos = doPoll
    } else {
      const [itens]: any = await pool.query(
        'SELECT text FROM checklist_items WHERE checklist_id = ? ORDER BY sort_order ASC',
        [poll.checklist_id],
      )
      itensValidos = itens.map((i: any) => i.text)
    }
    marcados = unirMarcados(selectedOptions, viaComando, itensValidos)
  }

  const completedCount = marcados.length
  const totalCount = poll.total_count || 1
  const completionPct = Math.round((completedCount / totalCount) * 10000) / 100

  await pool.query(
    `UPDATE checklist_daily_polls
     SET selected_options = ?, completed_count = ?, completion_pct = ?,
         last_vote_timestamp = ?, status = ?
     WHERE id = ?`,
    [
      JSON.stringify(marcados),
      completedCount,
      completionPct,
      voteTimestamp,
      completedCount >= totalCount ? 'completed' : 'sent',
      poll.id,
    ],
  )

  console.log(`[webhook] voto processado: ${completedCount}/${totalCount} (${completionPct}%)`)
}

async function handlePollVoteFailed(data: any): Promise<void> {
  // RN-Risco-1: enviar mensagem de apology
  const pollMessageId: string | undefined =
    data.pollMessageId ?? data.key?.id ?? data.id
  const chatId: string | undefined = data.chatId

  if (!pollMessageId || !chatId) {
    console.warn('[webhook] poll.vote.failed sem identificadores')
    return
  }

    // Dono do poll, se for achável sem custo; senão o evento fica sem usuário.
    let apologyUserId: string | null = null
    try {
      const [donos]: any = await pool.query(
        'SELECT user_id FROM checklist_daily_polls WHERE waha_poll_id LIKE ? LIMIT 1',
        [`%${pollMessageId}`],
      )
      apologyUserId = donos[0]?.user_id ?? null
    } catch { /* sem dono: segue com null */ }

    try {
      await sendTextToChat(
        chatId,
        'Desculpe, não conseguimos ler seu voto. Por favor, marque novamente na enquete acima.',
        { userId: apologyUserId, tipo: 'apology' },
      )
    console.log(`[webhook] mensagem de apology enviada para ${chatId}`)
  } catch (err: any) {
    console.error('[webhook] erro ao enviar apology:', err.message)
  }
}


export default router
