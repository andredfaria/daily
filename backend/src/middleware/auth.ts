import { Request, Response, NextFunction } from 'express'
import { apagarCookieSessao, COOKIE_SESSAO, gravarCookieSessao, lerCookie, pedidoDoApp } from '../services/cookieSessao'
import { validarSessao } from '../services/sessions'
import { registrarAtividade } from '../services/activityLog'

declare global {
  namespace Express {
    interface Request {
      userId?: string
      sessionId?: string
      /** A sessão veio do cookie, e não do cabeçalho Authorization. */
      sessaoPorCookie?: boolean
      /** Bytes exatos do corpo, guardados só em /api/webhooks para conferir o HMAC do WAHA. */
      rawBody?: Buffer
    }
  }
}

const SERVICE_ALLOWED_PATHS = [
  '/api/notifications',
  '/api/webhooks',
]

/**
 * Sessão pelo cookie HttpOnly. O Bearer continua valendo para aba aberta antes
 * da troca e para chamada de script; com os dois, o Bearer válido decide.
 */
export async function authMiddleware(req: Request, res: Response, next: NextFunction) {
  // Allow n8n service-to-service calls via API key — escopo restrito
  const apiKey = req.headers['x-api-key']
  if (process.env.N8N_API_KEY && apiKey === process.env.N8N_API_KEY) {
    const allowed = SERVICE_ALLOWED_PATHS.some(prefix => req.originalUrl.startsWith(prefix))
    if (!allowed) {
      return res.status(403).json({ error: 'Service account não tem acesso a este recurso' })
    }
    req.userId = '__service__'
    return next()
  }

  const header = req.headers.authorization
  const bearer = header?.startsWith('Bearer ') ? header.slice(7) : null
  const cookie = lerCookie(req.headers.cookie, COOKIE_SESSAO)
  if (!bearer && !cookie) {
    return res.status(401).json({ error: 'Entre para continuar' })
  }

  const userAgent = req.headers['user-agent']
  let sessao: { sessionId: string; userId: string; renovada: boolean } | null
  try {
    sessao = bearer ? await validarSessao(bearer, userAgent) : null
    if (!sessao && cookie) {
      if (!pedidoDoApp(req.method, req.headers)) {
        return res.status(403).json({ error: 'Pedido recusado: não veio do app' })
      }
      sessao = await validarSessao(cookie, userAgent)
      req.sessaoPorCookie = !!sessao
    }
  } catch (err) {
    console.error('[auth] erro ao validar sessão:', err)
    return res.status(500).json({ error: 'Erro interno do servidor' })
  }
  if (!sessao) {
    if (cookie) apagarCookieSessao(req, res)
    return res.status(401).json({ error: 'Sessão encerrada. Entre de novo.' })
  }
  if (sessao.renovada) {
    // O prazo no banco andou: o do cookie anda junto, no máximo uma vez por hora.
    if (req.sessaoPorCookie) gravarCookieSessao(req, res, cookie!)
    // É também o "acesso" do painel.
    void registrarAtividade({ userId: sessao.userId, kind: 'acesso', meta: { user_agent: userAgent ?? null } })
  }
  req.userId = sessao.userId
  req.sessionId = sessao.sessionId
  next()
}
