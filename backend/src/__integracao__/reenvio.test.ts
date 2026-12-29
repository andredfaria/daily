import { iniciarAmbiente, Ambiente, Usuario } from './ambiente'

let amb: Ambiente
let u: Usuario
beforeAll(async () => { amb = await iniciarAmbiente() })
afterAll(async () => { await amb.encerrar() })
beforeEach(async () => {
  amb.waha.status = 'WORKING'
  amb.waha.falharCom = null
  amb.waha.enviadas.length = 0
  u = await amb.criarUsuario()
})

const linhas = async (sql: string, p: any[] = []): Promise<any[]> => ((await amb.pool.query(sql, p)) as any)[0]

async function estourarLimite(): Promise<void> {
  await u.api.patch('/users/me', { monthly_expense_budget_limit: 10 })
  await u.api.post('/expenses', { amount: 50, description: 'mercado' })
}

describe('fila de reenvio', () => {
  it('falha certa libera a trava, entra na fila e sai quando o WAHA volta', async () => {
    const { checkBudgetAlert } = await import('../services/budgetAlertService')
    const { processarReenvios } = await import('../services/reenvio')
    await estourarLimite()

    amb.waha.falharCom = 422
    await expect(checkBudgetAlert(u.id)).rejects.toBeDefined()
    expect(await linhas('SELECT kind FROM message_claims WHERE user_id = ?', [u.id])).toEqual([])
    expect(await linhas('SELECT kind, attempts FROM message_retries WHERE user_id = ?', [u.id]))
      .toEqual([{ kind: 'expense_budget_alert', attempts: 0 }])

    // Ainda não chegou a hora.
    amb.waha.falharCom = null
    await processarReenvios()
    expect(amb.waha.enviadas).toHaveLength(0)

    await amb.pool.query('UPDATE message_retries SET next_attempt_at = NOW() - INTERVAL 1 MINUTE')
    await processarReenvios()
    expect(amb.waha.enviadas).toHaveLength(1)
    expect(amb.waha.enviadas[0].texto).toContain('Alerta de Gastos')
    expect(await linhas('SELECT id FROM message_retries WHERE user_id = ?', [u.id])).toEqual([])

    // A trava ficou de pé: rodar de novo não repete.
    await checkBudgetAlert(u.id)
    expect(amb.waha.enviadas).toHaveLength(1)
  })

  it('falha ambígua mantém a trava, não entra na fila e fica marcada', async () => {
    const { checkBudgetAlert } = await import('../services/budgetAlertService')
    await estourarLimite()
    amb.waha.falharCom = 502
    await expect(checkBudgetAlert(u.id)).rejects.toBeDefined()
    expect(await linhas('SELECT id FROM message_retries WHERE user_id = ?', [u.id])).toEqual([])
    const [claim] = await linhas('SELECT undefined_at, last_error FROM message_claims WHERE user_id = ?', [u.id])
    expect(claim.undefined_at).not.toBeNull()
    expect(claim.last_error).toBe('HTTP 502')
  })

  it('desiste depois do número máximo de tentativas', async () => {
    const { checkBudgetAlert } = await import('../services/budgetAlertService')
    const { processarReenvios } = await import('../services/reenvio')
    await estourarLimite()
    amb.waha.falharCom = 422
    await expect(checkBudgetAlert(u.id)).rejects.toBeDefined()
    for (let i = 0; i < 6; i++) {
      await amb.pool.query('UPDATE message_retries SET next_attempt_at = NOW() - INTERVAL 1 MINUTE')
      await processarReenvios()
    }
    expect(await linhas('SELECT id FROM message_retries WHERE user_id = ?', [u.id])).toEqual([])
    expect(amb.waha.enviadas).toHaveLength(0)
  })

  it('lembrete de conta com sessão fora é refeito e não duplica', async () => {
    const { materializeForUser } = await import('../services/notificationMaterializer')
    const { runDispatchForUser } = await import('../dispatcher')
    const { processarReenvioDeLembretes } = await import('../services/reenvio')
    const { formatDateSaoPaulo } = await import('../services/assetMath')
    const hoje = formatDateSaoPaulo(new Date())
    const conta = await u.api.post('/bills', { name: 'Luz', amount: 100, recurrence_type: 'once', due_date: hoje })
    expect(conta.status).toBe(201)

    amb.waha.status = 'SCAN_QR_CODE'
    await materializeForUser(u.id, hoje)
    expect(await runDispatchForUser(u.id)).toMatchObject({ failed: 1, sent: 0 })
    const status = await u.api.get('/waha/status')
    expect(status.data).toMatchObject({ connected: false, status: 'SCAN_QR_CODE', pending_retries: 1 })

    amb.waha.status = 'WORKING'
    await amb.pool.query('UPDATE notifications SET next_attempt_at = NOW() - INTERVAL 1 MINUTE WHERE next_attempt_at IS NOT NULL')
    expect(await processarReenvioDeLembretes()).toBe(1)
    expect(await processarReenvioDeLembretes()).toBe(0)
    expect(amb.waha.enviadas.filter((e) => e.texto?.includes('Luz'))).toHaveLength(1)
  })
})

describe('monitor da sessão', () => {
  it('guarda desde quando caiu e só avisa depois do prazo', async () => {
    const { verificarSessaoWaha } = await import('../services/wahaMonitor')
    amb.waha.status = 'STOPPED'
    const primeira = await verificarSessaoWaha()
    amb.waha.status = 'SCAN_QR_CODE'
    const segunda = await verificarSessaoWaha()
    // Mudou o detalhe, não o fato de estar fora: a hora continua a mesma.
    expect(segunda).toMatchObject({ connected: false, status: 'SCAN_QR_CODE', since: primeira.since })
    expect(await linhas(`SELECT id FROM activity_log WHERE kind = 'sessao_waha'`)).toEqual([])

    await amb.pool.query('UPDATE system_state SET changed_at = NOW() - INTERVAL 6 MINUTE')
    await verificarSessaoWaha()
    await verificarSessaoWaha()
    await new Promise((ok) => setTimeout(ok, 50))
    expect(await linhas(`SELECT status FROM activity_log WHERE kind = 'sessao_waha'`)).toEqual([{ status: 'falha' }])
  })
})
