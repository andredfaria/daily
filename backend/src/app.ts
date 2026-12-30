import express, { Request, Response, NextFunction } from 'express'
import cors from 'cors'

import pool from './db'
import billsRouter from './routes/bills'
import occurrencesRouter from './routes/occurrences'
import notificationsRouter from './routes/notifications'
import wahaRouter from './routes/waha'
import usersRouter from './routes/users'
import authRouter from './routes/auth'
import webhooksRouter from './routes/webhooks'
import checklistsRouter from './routes/checklists'
import analyticsRouter from './routes/analytics'
import assetsRouter from './routes/assets'
import expensesRouter from './routes/expenses'
import importacaoRouter from './routes/importacao'
import expenseGoalsRouter from './routes/expenseGoals'
import grupoRouter from './routes/grupo'
import investimentosRouter from './routes/investimentos'
import planejamentoRouter from './routes/planejamento'
import diarioRouter from './routes/diario'
import notesRouter from './routes/notes'
import metricsRouter from './routes/metrics'
import { agendaRouter, agendaConfigRouter } from './routes/agenda'
import lembretesRouter from './routes/lembretes'
import { atalhoRouter, atalhoTokensRouter } from './routes/atalho'
import adminRouter from './routes/admin'
import { activityErrorsMiddleware } from './middleware/activityErrors'
import { authMiddleware } from './middleware/auth'
import { adminMiddleware } from './middleware/admin'
import { limiteGeral } from './middleware/limiteGeral'
import { requestLogMiddleware } from './middleware/requestLog'
import { ErroHttp, mensagemPublica, traduzirErroDeCorpo } from './services/erroPublico'

/**
 * Monta o Express sem abrir porta nem ligar o agendador: o index.ts sobe o
 * servidor, e os testes de rota usam o mesmo app contra um MySQL de teste.
 */
export function criarApp(): express.Express {
  const app = express()

  app.use(cors({
    origin: process.env.ALLOWED_ORIGIN || (process.env.NODE_ENV === 'production' ? false : 'http://localhost:5173'),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Api-Key', 'X-Rotina'],
  }))

  const lerJson = express.json({
    // O HMAC do WAHA é calculado sobre o corpo cru; reserializar o JSON não
    // reproduz os mesmos bytes.
    verify: (req, _res, buf) => {
      if (req.url?.startsWith('/api/webhooks')) (req as Request).rawBody = buf
    },
  })
  // O extrato passa do teto de 100 KB: a rota dele lê o próprio corpo, depois do login.
  app.use((req, res, next) => (req.path.startsWith('/api/expenses/importar') ? next() : lerJson(req, res, next)))
  app.use(activityErrorsMiddleware)

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('X-XSS-Protection', '0') // Desabilitado intencionalmente — browsers modernos não usam e pode introduzir vulnerabilidades
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        "connect-src 'self'",
        "font-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; ')
    )
    next()
  })

  app.use(requestLogMiddleware)

  app.get('/api/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1')
      res.json({ status: 'ok', db: 'connected', timestamp: new Date().toISOString() })
    } catch (err: any) {
      // A rota é pública: host, usuário e nome do banco ficam só no log.
      console.error('[health] falha na conexão com banco:', err.message)
      res.locals.erroResposta = err?.message
      res.status(503).json({ status: 'degraded', db: 'error' })
    }
  })

  app.use('/api/auth', authRouter)
  app.use('/api/webhooks', webhooksRouter)
  // Atalho do iPhone: autenticado pelo token próprio (rtn_...), não pela sessão.
  app.use('/api/atalho', atalhoRouter)
  // Agenda de vencimentos (ICS): o token vai na URL do arquivo.
  app.use('/api/agenda', agendaRouter)
  app.use(authMiddleware)
  app.use(limiteGeral)
  app.use('/api/bills', billsRouter)
  app.use('/api/checklists', checklistsRouter)
  app.use('/api/occurrences', occurrencesRouter)
  app.use('/api/notifications', notificationsRouter)
  app.use('/api/waha', wahaRouter)
  app.use('/api/users', usersRouter)
  app.use('/api/analytics', analyticsRouter)
  app.use('/api/assets', assetsRouter)
  app.use('/api/expenses/importar', importacaoRouter)
  app.use('/api/expenses', expensesRouter)
  app.use('/api/expense-goals', expenseGoalsRouter)
  app.use('/api/grupo', grupoRouter)
  app.use('/api/investimentos', investimentosRouter)
  app.use('/api/planejamento', planejamentoRouter)
  app.use('/api/diario', diarioRouter)
  app.use('/api/notes', notesRouter)
  app.use('/api/metrics', metricsRouter)
  app.use('/api/lembretes', lembretesRouter)
  app.use('/api/integracoes/atalho', atalhoTokensRouter)
  app.use('/api/integracoes/agenda', agendaConfigRouter)
  app.use('/api/admin', adminMiddleware, adminRouter)

  app.use((req: Request, res: Response) => {
    console.warn(`[404] rota não encontrada: ${req.method} ${req.path}`)
    res.status(404).json({ error: `rota não encontrada: ${req.method} ${req.path}` })
  })

  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ErroHttp) return res.status(err.status).json({ error: err.message })

    // JSON quebrado ou corpo grande demais é erro de quem chamou, não 500.
    const doCorpo = traduzirErroDeCorpo(err)
    if (doCorpo) return res.status(doCorpo.status).json({ error: doCorpo.mensagem })

    console.error(`[500] erro em ${req.method} ${req.path}:`, err)
    res.locals.erroResposta = err?.stack || err?.message || 'erro interno'
    res.status(500).json({ error: mensagemPublica(err) })
  })

  return app
}
