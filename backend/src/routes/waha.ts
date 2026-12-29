import { Router, Request, Response } from 'express'
import pool from '../db'
import { wahaClient, sendWhatsAppText, WhatsAppNumberNotFoundError, fetchWhatsAppProfile, configureWahaWebhook, getWahaWebhookStatus } from '../services/waha'
import { mensagemErroWaha } from '../services/erroPublico'
import { contarReenviosPendentes } from '../services/filaReenvio'
import { verificarSessaoWaha } from '../services/wahaMonitor'

const router = Router()

// GET /api/waha/status
// Consulta o WAHA na hora e devolve também desde quando está assim e quantas
// mensagens deste usuário esperam reenvio.
router.get('/status', async (req: Request, res: Response) => {
  try {
    const [estado, pendentes] = await Promise.all([
      verificarSessaoWaha(),
      contarReenviosPendentes(req.userId),
    ])
    res.json({ ...estado, session: process.env.WAHA_SESSION || 'default', pending_retries: pendentes })
  } catch (err: any) {
    console.error('[waha] status:', err)
    res.json({ connected: false, status: 'INDISPONIVEL', since: null, checked_at: null, pending_retries: 0 })
  }
})

// POST /api/waha/reconnect
router.post('/reconnect', async (_req: Request, res: Response) => {
  try {
    const session = process.env.WAHA_SESSION || 'default'
    const { data } = await wahaClient().post(`/api/sessions/${session}/restart`)
    res.json({ status: data.status ?? 'restarting', qr_code: data.qr ?? undefined })
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// POST /api/waha/disconnect
router.post('/disconnect', async (_req: Request, res: Response) => {
  try {
    const session = process.env.WAHA_SESSION || 'default'
    await wahaClient().post(`/api/sessions/${session}/stop`)
    res.json({ status: 'stopped' })
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// POST /api/waha/test-message
// Envia uma mensagem de teste para o número WhatsApp configurado no perfil do usuário.
// Retorna { success: true, to, message_id } ou { success: false, error }
router.post('/test-message', async (req: Request, res: Response) => {
  try {
    // 1. Buscar número do usuário no banco
    const [rows]: any = await pool.query('SELECT whatsapp_number, name FROM users WHERE id = ?', [req.userId])

    if (!rows.length || !rows[0].whatsapp_number) {
      return res.status(400).json({
        success: false,
        error: 'Nenhum número WhatsApp configurado. Acesse Configurações > Perfil e defina seu número.',
      })
    }

    const rawNumber: string = rows[0].whatsapp_number
    const userName: string = rows[0].name || 'Usuário'

    // 2. Validar comprimento mínimo
    const digits = rawNumber.replace(/\D/g, '')
    if (digits.length < 10) {
      return res.status(400).json({
        success: false,
        error: `Número inválido: "${rawNumber}". Use o formato +55 (11) 99999-9999.`,
      })
    }

    // 3. Verificar se sessão WAHA está ativa
    const session = process.env.WAHA_SESSION || 'default'
    try {
      const { data: sessionData } = await wahaClient().get(`/api/sessions/${session}`)
      if (sessionData.status !== 'WORKING') {
        return res.status(503).json({
          success: false,
          error: `Sessão WAHA não está ativa (status: ${sessionData.status}). Reconecte primeiro.`,
        })
      }
    } catch (sessionErr: any) {
      return res.status(503).json({
        success: false,
        error: `Não foi possível verificar a sessão WAHA: ${mensagemErroWaha(sessionErr)}`,
      })
    }

    // 4. Resolver número e enviar (valida existência com/sem 9 automaticamente)
    const now = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
    const body = `✅ *Teste de Integração — Rotina*\n\nOlá, ${userName}! Esta é uma mensagem de teste enviada em ${now}.\n\nSe você está recebendo isso, o envio de notificações está funcionando corretamente. 🎉`

    try {
      const { id: messageId } = await sendWhatsAppText(rawNumber, body, { userId: req.userId, tipo: 'teste_integracao' })
      return res.json({ success: true, to: rawNumber, message_id: messageId })
    } catch (sendErr) {
      if (sendErr instanceof WhatsAppNumberNotFoundError) {
        return res.status(400).json({
          success: false,
          error: `Número ${rawNumber} não foi encontrado no WhatsApp. Verifique o número em Configurações > Perfil.`,
        })
      }
      throw sendErr
    }
  } catch (err: any) {
    const detail = mensagemErroWaha(err)
    console.error('[waha] test-message falhou:', JSON.stringify(err.response?.data ?? err.message, null, 2))
    return res.status(500).json({
      success: false,
      error: detail,
    })
  }
})

// GET /api/waha/profile
router.get('/profile', async (req: Request, res: Response) => {
  try {
    const [rows]: any = await pool.query(
      'SELECT whatsapp_number FROM users WHERE id = ?',
      [req.userId]
    )
    if (!rows.length || !rows[0].whatsapp_number) {
      return res.status(400).json({ error: 'Nenhum número WhatsApp configurado.' })
    }

    const session = process.env.WAHA_SESSION || 'default'
    const { data: sessionData } = await wahaClient().get(`/api/sessions/${session}`)
    if (sessionData.status !== 'WORKING') {
      return res.status(503).json({
        error: `WhatsApp desconectado (status: ${sessionData.status}). Reconecte primeiro.`,
      })
    }

    const profile = await fetchWhatsAppProfile(rows[0].whatsapp_number)
    return res.json(profile)
  } catch (err: any) {
    const detail = mensagemErroWaha(err)
    return res.status(503).json({ error: detail })
  }
})

// POST /api/waha/register-webhook
// Re-registra o webhook no WAHA sem reiniciar o servidor.
// Útil quando BACKEND_PUBLIC_URL não estava definida na última startup.
router.post('/register-webhook', async (_req: Request, res: Response) => {
  const backendPublicUrl = process.env.BACKEND_PUBLIC_URL ?? ''
  if (!backendPublicUrl) {
    return res.status(400).json({
      ok: false,
      error: 'BACKEND_PUBLIC_URL não definida — configure a variável de ambiente e reinicie o servidor',
    })
  }

  try {
    await configureWahaWebhook(backendPublicUrl)
    const status = await getWahaWebhookStatus(backendPublicUrl)
    return res.json({ ok: true, ...status })
  } catch (err: any) {
    const detail = mensagemErroWaha(err)
    return res.status(500).json({ ok: false, error: detail })
  }
})

// GET /api/waha/webhook-status
// Retorna a configuração atual de webhooks na sessão WAHA.
router.get('/webhook-status', async (_req: Request, res: Response) => {
  const backendPublicUrl = process.env.BACKEND_PUBLIC_URL ?? ''
  try {
    const status = await getWahaWebhookStatus(backendPublicUrl)
    return res.json(status)
  } catch (err: any) {
    const detail = mensagemErroWaha(err)
    return res.status(503).json({ registered: false, error: detail })
  }
})

export default router
