import express, { Request, Response, NextFunction } from 'express'
import cors from 'cors'
import * as dotenv from 'dotenv'
import path from 'path'

dotenv.config({ path: path.join(__dirname, '../../.env') })
dotenv.config({ path: '/.env' })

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
import expenseGoalsRouter from './routes/expenseGoals'
import { atalhoRouter, atalhoTokensRouter } from './routes/atalho'
import { agendaRouter, agendaConfigRouter } from './routes/agenda'
import notesRouter from './routes/notes'
import remindersRouter from './routes/reminders'
import metricsRouter from './routes/metrics'
import { activityErrorsMiddleware } from './middleware/activityErrors'
import { authMiddleware } from './middleware/auth'
import { adminMiddleware } from './middleware/admin'
import adminRouter from './routes/admin'
import { initScheduler } from './scheduler'
import { runMigrations } from './migrate'
import { configureWahaWebhook } from './services/waha'
import { backfillPixEncryption } from './services/pixCrypto'

const app = express()
const PORT = Number(process.env.PORT) || 4000

app.use(cors({
  origin: process.env.ALLOWED_ORIGIN || (process.env.NODE_ENV === 'production' ? false : 'http://localhost:5173'),
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Api-Key'],
}))

app.use(express.json({
  // O HMAC do WAHA é calculado sobre o corpo cru; reserializar o JSON não
  // reproduz os mesmos bytes.
  verify: (req, _res, buf) => {
    if (req.url?.startsWith('/api/webhooks')) (req as Request).rawBody = buf
  },
}))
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

app.use((req: Request, _res: Response, next: NextFunction) => {
  // O token da agenda vai na URL; não pode ficar no log.
  const caminho = req.path.startsWith('/api/agenda/') ? '/api/agenda/***' : req.path
  console.log(`[req] ${req.method} ${caminho}`)
  next()
})

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1')
    res.json({ status: 'ok', db: 'connected', timestamp: new Date().toISOString() })
  } catch (err: any) {
    console.error('[health] falha na conexão com banco:', err.message)
    res.status(503).json({ status: 'degraded', db: 'error', error: err.message })
  }
})

app.use('/api/auth', authRouter)
app.use('/api/webhooks', webhooksRouter)
// Atalho do iPhone: autenticado pelo token próprio (rtn_...), não pela sessão.
app.use('/api/atalho', atalhoRouter)
// Agenda de vencimentos (ICS): o token vai na URL do arquivo.
app.use('/api/agenda', agendaRouter)
app.use(authMiddleware)
app.use('/api/notes', notesRouter)
app.use('/api/reminders', remindersRouter)
app.use('/api/metrics', metricsRouter)
app.use('/api/bills', billsRouter)
app.use('/api/checklists', checklistsRouter)
app.use('/api/occurrences', occurrencesRouter)
app.use('/api/notifications', notificationsRouter)
app.use('/api/waha', wahaRouter)
app.use('/api/users', usersRouter)
app.use('/api/analytics', analyticsRouter)
app.use('/api/assets', assetsRouter)
app.use('/api/expenses', expensesRouter)
app.use('/api/expense-goals', expenseGoalsRouter)
app.use('/api/integracoes/atalho', atalhoTokensRouter)
app.use('/api/integracoes/agenda', agendaConfigRouter)
app.use('/api/admin', adminMiddleware, adminRouter)

app.use((req: Request, res: Response) => {
  console.warn(`[404] rota não encontrada: ${req.method} ${req.path}`)
  res.status(404).json({ error: `rota não encontrada: ${req.method} ${req.path}` })
})

app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  console.error(`[500] erro em ${req.method} ${req.path}:`, err)
  res.locals.erroResposta = err?.stack || err?.message || 'erro interno'
  res.status(500).json({ error: err.message || 'erro interno' })
})

process.on('uncaughtException', (err) => {
  console.error('[fatal] uncaughtException:', err)
  process.exit(1)
})

process.on('unhandledRejection', (reason) => {
  console.error('[fatal] unhandledRejection:', reason)
  process.exit(1)
})

async function start() {
  try {
    await runMigrations()
    await backfillPixEncryption()
  } catch (err: any) {
    console.error('[start] erro na migração:', err.message)
    process.exit(1)
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[backend] running on port ${PORT}`)
    console.log(`[backend] DB_HOST=${process.env.DB_HOST || 'não definido'}`)
    console.log(`[backend] DB_NAME=${process.env.DB_NAME || 'não definido'}`)
    console.log(`[backend] DB_USER=${process.env.DB_USER || 'não definido'}`)
    console.log(`[backend] DB_PASSWORD=${process.env.DB_PASSWORD ? '***definido***' : 'não definido'}`)
    initScheduler()

    const backendPublicUrl = process.env.BACKEND_PUBLIC_URL
    if (backendPublicUrl) {
      configureWahaWebhook(backendPublicUrl)
    } else {
      console.warn('[backend] BACKEND_PUBLIC_URL não definido — webhook do WAHA não será configurado automaticamente')
    }
  })
}

start()
