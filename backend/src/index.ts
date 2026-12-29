import * as dotenv from 'dotenv'
import path from 'path'

dotenv.config({ path: path.join(__dirname, '../../.env') })
dotenv.config({ path: '/.env' })

import { instalarLogEstruturado } from './services/logger'
import { criarApp } from './app'
import { initScheduler } from './scheduler'
import { runMigrations } from './migrate'
import { configureWahaWebhook } from './services/waha'
import { backfillPixEncryption } from './services/pixCrypto'

instalarLogEstruturado()

const PORT = Number(process.env.PORT) || 4000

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

  criarApp().listen(PORT, '0.0.0.0', () => {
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
