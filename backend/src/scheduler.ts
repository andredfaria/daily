// backend/src/scheduler.ts
import cron from 'node-cron'
import pool from './db'
import { registrarAtividade, limparAtividadeAntiga } from './services/activityLog'
import { runDispatchForUser } from './dispatcher'
import { materializeForUser, getTodaySaoPaulo } from './services/notificationMaterializer'
import { sendPollsForHour } from './services/checklistDispatcher'
import { enviarLembretesDeChecklist } from './services/checklistReminder'
import { sendWeeklySummary, sendMonthlySummary } from './services/summaryService'
import { checkBudgetAlert } from './services/budgetAlertService'
import { checkCategoryBudgets } from './services/orcamentoCategoriaStore'
import { checkAssetAlerts } from './services/assetAlertService'
import { syncUserAssets } from './services/assetQuoteSync'
import { configureWahaWebhook } from './services/waha'
import { chaveDoTick } from './services/schedulerTick'
import { completarOcorrencias, encerrarParceladas } from './services/occurrenceGenerator'
import { emParalelo } from './services/concorrencia'
import { gravarUsoDeApi } from './services/cotaApiStore'
import { enviarLembretesVencidos } from './services/lembretes'
import { processarReenvioDeLembretes, processarReenvios } from './services/reenvio'
import { verificarSessaoWaha } from './services/wahaMonitor'

function getCurrentDayOfMonthSaoPaulo(): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
  }).formatToParts(new Date())
  return parseInt(parts.find(p => p.type === 'day')?.value ?? '1', 10)
}

function getCurrentDayOfWeekSaoPaulo(): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'short',
  }).formatToParts(new Date())
  const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
  const weekday = parts.find(p => p.type === 'weekday')?.value ?? 'Sun'
  return weekdayMap[weekday] ?? 0
}

// Reserva o tick da hora na scheduler_ticks. Só quem insere a linha roda: o cron
// e a recuperação do boot podem cair na mesma hora (ou duas instâncias no mesmo
// minuto), e repetir o tick reprocessaria todo mundo.
async function reservarTick(chave: string): Promise<boolean> {
  const [result]: any = await pool.query(
    'INSERT IGNORE INTO scheduler_ticks (tick_key) VALUES (?)',
    [chave]
  )
  return result.affectedRows === 1
}

async function executarTick(origem: 'cron' | 'boot'): Promise<void> {
  const { chave, hora } = chaveDoTick()

  let reservado: boolean
  try {
    reservado = await reservarTick(chave)
  } catch (err: any) {
    // Sem a tabela, o cron segue rodando como antes; a recuperação não arrisca.
    console.error(`[scheduler] erro ao reservar tick ${chave}:`, err.message)
    reservado = origem === 'cron'
  }

  if (!reservado) {
    if (origem === 'cron') console.log(`[scheduler] tick ${chave}h já executado — pulando`)
    return
  }

  if (origem === 'boot') {
    console.log(`[scheduler] tick ${chave}h não rodou (container fora no minuto 0) — recuperando`)
  }

  const inicio = Date.now()
  await runTick(hora)
  const duracao = Date.now() - inicio
  console.log(`[scheduler] tick ${chave}h concluído em ${(duracao / 1000).toFixed(1)}s`)

  try {
    await pool.query('UPDATE scheduler_ticks SET duration_ms = ? WHERE tick_key = ?', [duracao, chave])
    await pool.query('DELETE FROM scheduler_ticks WHERE ran_at < NOW() - INTERVAL 7 DAY')
  } catch (err: any) {
    console.error('[scheduler] erro ao fechar o tick em scheduler_ticks:', err.message)
  }
}

export async function initScheduler(): Promise<void> {
  cron.schedule('0 * * * *', () => executarTick('cron'), { timezone: 'America/Sao_Paulo' })
  cron.schedule('* * * * *', () => { void runTickMinuto() }, { timezone: 'America/Sao_Paulo' })
  console.log('[scheduler] cron horário e de minuto registrados (timezone America/Sao_Paulo)')

  // Deploy ou queda no minuto 0 perdia o tick da hora inteira. Só a hora
  // corrente é recuperada: as funções do tick consultam "agora", não uma data
  // passada. Repetir é seguro — envios passam por message_claims ou pelo claim
  // de notifications.status, e o snapshot é upsert.
  // Completa os vencimentos antes do tick: o lembrete de hoje só sai se a
  // ocorrência existir.
  completarVencimentos()
    .then(() => executarTick('boot'))
    .catch((err: any) =>
      console.error('[scheduler] erro na recuperação do tick:', err.message)
    )
}

async function completarVencimentos(): Promise<void> {
  try {
    const geradas = await completarOcorrencias()
    if (geradas) console.log(`[scheduler] ${geradas} vencimento(s) completado(s)`)
    // Depois de completar: a última parcela precisa existir para a conta fechar.
    await encerrarParceladas()
  } catch (err: any) {
    console.error('[scheduler] erro ao completar vencimentos:', err.message)
    void registrarAtividade({ kind: 'erro_tick', status: 'falha', ref: 'vencimentos', error: err.message })
  }
}

// Quantos usuários o tick atende ao mesmo tempo. O pool do banco tem 10 conexões
// e a API também precisa delas durante o tick.
const CONCORRENCIA = Math.max(1, Number(process.env.TICK_CONCORRENCIA) || 4)

/** Roda uma etapa do tick; erro nela fica no log e não derruba as outras. */
async function etapa(ref: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn()
  } catch (err: any) {
    console.error(`[scheduler] erro na etapa ${ref}:`, err.message)
    void registrarAtividade({ kind: 'erro_tick', status: 'falha', ref, error: err.message })
  }
}

/** Mesma coisa por usuário, com concorrência limitada. */
async function paraCada<T extends { id: string }>(
  ref: string,
  usuarios: T[],
  fn: (u: T) => Promise<unknown>,
): Promise<void> {
  const falhas = await emParalelo(usuarios, CONCORRENCIA, async (u) => { await fn(u) })
  for (const { item, erro } of falhas) {
    console.error(`[scheduler] erro em ${ref} (usuário ${item.id}):`, erro.message)
    void registrarAtividade({ userId: item.id, kind: 'erro_tick', status: 'falha', ref, error: erro.message })
  }
}

async function buscarUsuarios(sql: string, params: unknown[] = []): Promise<any[]> {
  const [rows]: any = await pool.query(sql, params)
  return rows
}

export async function runTick(hour: number): Promise<void> {
  const today = getTodaySaoPaulo()
  console.log(`[scheduler] tick ${String(hour).padStart(2, '0')}h (${today} BRT)`)

  // --- Reafirma webhook do WAHA (autocorreção caso a sessão tenha perdido a config) ---
  const backendPublicUrl = process.env.BACKEND_PUBLIC_URL
  if (backendPublicUrl) {
    await etapa('webhook_waha', () => configureWahaWebhook(backendPublicUrl))
  }

  // --- Vencimentos: uma vez por dia mantém 12 meses à frente ---
  if (hour === 0) {
    await completarVencimentos()
    // Retenção do log de atividade (90 dias).
    try {
      const apagados = await limparAtividadeAntiga()
      console.log(`[scheduler] ${apagados} evento(s) antigo(s) do log de atividade apagado(s)`)
    } catch (err: any) {
      console.error('[scheduler] erro ao limpar log de atividade:', err.message)
    }
  }

  // --- Envio de notificações de contas ---
  await etapa('contas', async () => {
    const users = await buscarUsuarios(
      `SELECT id FROM users
       WHERE notification_time = ? AND whatsapp_alerts_enabled = 1 AND is_active = 1`,
      [hour]
    )
    if (!users.length) return
    console.log(`[scheduler] ${users.length} usuário(s) elegível(eis) para envio de contas`)
    await paraCada('scheduler:contas', users, async ({ id }) => {
      await materializeForUser(id, today)
      await runDispatchForUser(id)
    })
  })

  // --- Envio de checklists ---
  await etapa('checklists', () => sendPollsForHour(hour, CONCORRENCIA))

  // --- Lembrete do que falta no checklist ---
  await etapa('lembrete_checklist', () => enviarLembretesDeChecklist(hour, CONCORRENCIA))

  // --- Resumo semanal (apenas às 8h BRT) ---
  if (hour === 8) {
    await etapa('resumo_semanal', async () => {
      const users = await buscarUsuarios(
        `SELECT id FROM users WHERE summary_enabled = 1 AND summary_day_of_week = ? AND is_active = 1 AND whatsapp_alerts_enabled = 1`,
        [getCurrentDayOfWeekSaoPaulo()]
      )
      await paraCada('summaryService', users, ({ id }) => sendWeeklySummary(id))
    })
  }

  // --- Sumário mensal (dia 1, 8h BRT) ---
  if (hour === 8 && getCurrentDayOfMonthSaoPaulo() === 1) {
    await etapa('resumo_mensal', async () => {
      const users = await buscarUsuarios(
        `SELECT id FROM users WHERE monthly_summary_enabled = 1 AND is_active = 1 AND whatsapp_alerts_enabled = 1`
      )
      await paraCada('summaryService:mensal', users, ({ id }) => sendMonthlySummary(id))
    })
  }

  // --- Alerta de limite de gastos (executa às 9h) ---
  if (hour === 9) {
    await etapa('orcamento', async () => {
      const users = await buscarUsuarios(
        `SELECT id FROM users
          WHERE monthly_expense_budget_limit IS NOT NULL AND is_active = 1`
      )
      await paraCada('budgetAlertService', users, ({ id }) => checkBudgetAlert(id))
    })
    await etapa('orcamento_categoria', async () => {
      const users = await buscarUsuarios(
        `SELECT id FROM users u
          WHERE is_active = 1 AND whatsapp_alerts_enabled = 1
            AND EXISTS (SELECT 1 FROM category_budgets o WHERE o.user_id = u.id)`
      )
      await paraCada('orcamentoCategoria', users, ({ id }) => checkCategoryBudgets(id))
    })
  }

  // --- Ativos: coleta diária de cotação + alerta (hora configurável, default 11h) ---
  // A coleta roda para todo mundo que tem ativo, mesmo com alerta desligado —
  // senão quem desliga alerta fica sem histórico de patrimônio.
  await etapa('ativos', async () => {
    const users = await buscarUsuarios(
      `SELECT u.id, u.asset_alerts_enabled, u.whatsapp_alerts_enabled
         FROM users u
        WHERE u.is_active = 1 AND u.asset_alert_hour = ?
          AND EXISTS (SELECT 1 FROM assets a WHERE a.user_id = u.id AND a.is_active = 1)`,
      [hour]
    )
    await paraCada('assetAlertService', users, async (u) => {
      const synced = await syncUserAssets(u.id)
      if (u.asset_alerts_enabled && u.whatsapp_alerts_enabled) {
        await checkAssetAlerts(u.id, synced)
      }
    })
  })
}

// --- Tick de minuto: o que não pode esperar a próxima hora cheia ---

let minutoEmAndamento = false

/**
 * Vigia a sessão do WhatsApp, grava o uso das APIs de cotação e, com a sessão
 * de pé, manda os lembretes livres da hora e refaz os envios que falharam. Um
 * tick lento faz o seguinte pular.
 */
export async function runTickMinuto(): Promise<void> {
  if (minutoEmAndamento) return
  minutoEmAndamento = true
  try {
    await etapa('cota_api', gravarUsoDeApi)

    let conectado = false
    await etapa('sessao_waha', async () => { conectado = (await verificarSessaoWaha()).connected })
    // Lembrete vencido com a sessão fora espera aqui e sai, com aviso de atraso, quando ela volta.
    if (!conectado) return

    await etapa('lembretes', async () => {
      const enviados = await enviarLembretesVencidos()
      if (enviados > 0) console.log(`[scheduler] ${enviados} lembrete(s) enviado(s)`)
    })
    await etapa('reenvio', async () => {
      const refeitas = (await processarReenvios()) + (await processarReenvioDeLembretes())
      if (refeitas > 0) console.log(`[scheduler] ${refeitas} mensagem(ns) refeita(s) pela fila de reenvio`)
    })
  } finally {
    minutoEmAndamento = false
  }
}
