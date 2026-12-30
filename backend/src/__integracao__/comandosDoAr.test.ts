import { iniciarAmbiente, type Ambiente, type Usuario } from './ambiente'
import { relogioSP, somarDias } from '../services/datas'

/** O que entrou em produção pelas PRs 12 e 13 e tem de continuar igual. */

let amb: Ambiente
let u: Usuario
const hoje = relogioSP(new Date()).data
const linhas = async (sql: string, p: any[] = []): Promise<any[]> => ((await amb.pool.query(sql, p)) as any)[0]
const logDe = (id: string) => linhas("SELECT detail FROM activity_log WHERE user_id = ? AND kind = 'msg_enviada'", [id])

beforeAll(async () => { amb = await iniciarAmbiente() })
afterAll(async () => { await amb.encerrar() })
beforeEach(async () => {
  u = await amb.criarUsuario()
  amb.waha.enviadas.length = 0
  amb.waha.falharCom = null
})

describe('/registrar', () => {
  it('cria a medida no primeiro uso, soma no dia, desfaz e não deixa o valor no log', async () => {
    expect(await amb.mandarMensagem(u, '/registrar água 500')).toContain('500')
    expect(await amb.mandarMensagem(u, '/registrar água 250')).toContain('750')
    expect(await amb.mandarMensagem(u, '/registrar')).toContain('750')
    expect(await amb.mandarMensagem(u, '/desfazer')).toBe('↩️ Apaguei o último registro de medida.')
    expect(await linhas('SELECT value FROM metric_entries WHERE user_id = ?', [u.id])).toEqual([{ value: '500.00' }])
    expect(JSON.stringify(await logDe(u.id))).not.toMatch(/500|750/)
    expect((await u.api.get('/metrics')).status).toBe(200)
  })
})

describe('notas', () => {
  it('a da aba Notas, a do Diário e a do /nota são a mesma lista', async () => {
    expect(await amb.mandarMensagem(u, '/nota comprei o presente da Bia')).toContain('Guardei no diário')
    expect((await u.api.post('/notes', { text: 'pela aba Notas' })).status).toBe(201)
    await u.api.post('/diario/notas', { texto: 'pelo Diário', data: somarDias(hoje, -1) })

    const resposta = await amb.mandarMensagem(u, '/notas')
    for (const t of ['presente da Bia', 'pela aba Notas', 'pelo Diário']) expect(resposta).toContain(t)
    expect((await u.api.get('/diario')).data.dias[0].notas.map((n: any) => n.texto).sort())
      .toEqual(['comprei o presente da Bia', 'pela aba Notas'])
    expect(await linhas('SELECT COUNT(*) AS n FROM notes WHERE user_id = ? AND entry_date IS NULL', [u.id])).toEqual([{ n: 0 }])
    expect(JSON.stringify(await logDe(u.id))).not.toContain('presente')
  })
})

describe('/cancelar', () => {
  it('cancela por número ou nome, e /desfazer traz de volta', async () => {
    await amb.mandarMensagem(u, '/lembrar amanhã 9h dentista')
    await amb.mandarMensagem(u, '/lembrar toda terça 20h lixo')
    expect(await amb.mandarMensagem(u, '/cancelar lixo')).toContain('Cancelei: *Lixo*')
    expect((await u.api.get('/lembretes')).data.proximos).toHaveLength(1)
    expect(await amb.mandarMensagem(u, '/desfazer')).toContain('voltou a valer')
    expect((await u.api.get('/lembretes')).data.proximos.map((l: any) => l.rotulo).sort()).toEqual(['', 'toda terça'])
    const lista = await amb.mandarMensagem(u, '/lembretes')
    const numero = lista.match(/^(\d)\. Dentista/m)![1]
    expect(await amb.mandarMensagem(u, `/cancelar ${numero}`)).toContain('Cancelei: *Dentista*')
    expect(await amb.mandarMensagem(u, '/cancelar nada disso')).toContain('Não achei esse lembrete')
  })

  it('o que perdeu a hora enquanto cancelado não volta', async () => {
    await amb.mandarMensagem(u, '/lembrar amanhã 9h dentista')
    await amb.mandarMensagem(u, '/cancelar 1')
    await amb.pool.query('UPDATE reminders SET next_at = NOW() - INTERVAL 1 HOUR WHERE user_id = ?', [u.id])
    expect(await amb.mandarMensagem(u, '/desfazer')).toContain('não pode mais voltar')
  })
})

describe('lembrete', () => {
  it('sai mesmo com os avisos desligados, e o que não pôde ser entregue aparece como falha', async () => {
    const { enviarLembretesVencidos } = await import('../services/lembretes')
    await amb.pool.query('UPDATE users SET whatsapp_alerts_enabled = 0 WHERE id = ?', [u.id])
    const vencer = () => amb.pool.query("UPDATE reminders SET next_at = NOW() - INTERVAL 1 MINUTE WHERE user_id = ? AND status = 'active'", [u.id])
    await u.api.post('/lembretes', { texto: 'Sai', data: somarDias(hoje, 1), hora: '10:00' })
    await vencer()
    await enviarLembretesVencidos()
    expect(amb.waha.enviadas.map((e) => e.texto)).toEqual(['⏰ *Lembrete*\nSai'])

    await u.api.post('/lembretes', { texto: 'Falha', data: somarDias(hoje, 1), hora: '10:00' })
    await vencer()
    amb.waha.falharCom = 422
    const erro = jest.spyOn(console, 'error').mockImplementation(() => {})
    await enviarLembretesVencidos()
    erro.mockRestore()
    const { enviados } = (await u.api.get('/lembretes')).data
    expect(enviados.map((l: any) => [l.texto, l.falhou]).sort()).toEqual([['Falha', true], ['Sai', false]])
  })

  it('guarda vários dias da semana e todos os tipos de repetição', async () => {
    const criar = (texto: string, repeticao: any) => u.api.post('/lembretes', { texto, data: hoje, hora: '10:00', repeticao })
    await criar('a', { tipo: 'weekly', dias: [2, 4] })
    await criar('b', { tipo: 'weekly', dias: [1, 2, 3, 4, 5] })
    await criar('c', { tipo: 'weekly', dias: [0, 1, 2, 3, 4, 5, 6] })
    await criar('d', { tipo: 'monthly', dia: 31 })
    expect(await linhas('SELECT text, recurrence, day, week_days FROM reminders WHERE user_id = ? ORDER BY text', [u.id])).toEqual([
      { text: 'a', recurrence: 'weekly', day: 2, week_days: [2, 4] }, { text: 'b', recurrence: 'weekdays', day: null, week_days: null },
      { text: 'c', recurrence: 'daily', day: null, week_days: null }, { text: 'd', recurrence: 'monthly', day: 31, week_days: null },
    ])
    const { proximos } = (await u.api.get('/lembretes')).data
    expect(proximos.map((l: any) => l.rotulo).sort()).toEqual(['dias úteis', 'toda terça e quinta', 'todo dia', 'todo dia 31'])
  })
})

describe('/resumo e limite no /gasto', () => {
  it('mostram o que resta do mês', async () => {
    await amb.pool.query('UPDATE users SET monthly_expense_budget_limit = 1000 WHERE id = ?', [u.id])
    expect(await amb.mandarMensagem(u, '/gasto 100 mercado')).toMatch(/de R\$.1\.000,00\nRestam R\$.900,00/)
    expect(await amb.mandarMensagem(u, '/resumo')).toMatch(/Restam R\$.900,00/)
  })
})

describe('reação 👍 no lembrete de conta', () => {
  const lembrada = async (dono: Usuario, extra: object = {}) => {
    const { data: conta } = await dono.api.post('/bills', { name: 'Luz', amount: 100, recurrence_type: 'once', due_date: hoje, ...extra })
    const [o] = await linhas('SELECT id FROM bill_occurrences WHERE bill_id = ?', [conta.id])
    const id = `3EB0${conta.id.replace(/-/g, '').slice(0, 16).toUpperCase()}`
    await amb.pool.query('DELETE FROM notifications WHERE bill_occurrence_id = ?', [o.id])
    await amb.pool.query(
      `INSERT INTO notifications (user_id, bill_occurrence_id, type, scheduled_for, status, waha_message_id) VALUES (?, ?, 'on_due_date', NOW(), 'sent', ?)`,
      [dono.id, o.id, `true_${dono.numero}@c.us_${id}`])
    return { occ: o.id, id }
  }
  let seq = 0
  const reagir = async (quem: Usuario, id: string, text = '👍') => {
    const antes = amb.waha.enviadas.length
    await quem.api.post('/webhooks/waha-poll', {
      event: 'message.reaction',
      payload: { id: `reacao-${++seq}`, from: `${quem.numero}@c.us`, fromMe: false, reaction: { text, messageId: `true_123@lid_${id}` } },
    })
    for (let i = 0; i < 40 && amb.waha.enviadas.length === antes; i++) await new Promise((ok) => setTimeout(ok, 25))
    return amb.waha.enviadas.slice(antes)[0]?.texto ?? ''
  }
  const paga = async (occ: string) => (await linhas('SELECT paid_at IS NOT NULL AS p FROM bill_occurrences WHERE id = ?', [occ]))[0].p

  it('marca como paga uma vez, e /desfazer reabre', async () => {
    const { occ, id } = await lembrada(u)
    expect(await reagir(u, id, '❤️')).toBe('')
    expect(await reagir(u, id)).toContain('Luz paga')
    expect(await reagir(u, id)).toContain('já estava paga')
    expect(await paga(occ)).toBe(1)
    expect(await amb.mandarMensagem(u, '/desfazer')).toContain('voltou para em aberto')
    expect(await paga(occ)).toBe(0)
  })

  it('variável pede o valor, e ninguém paga a conta de outra pessoa', async () => {
    const { occ, id } = await lembrada(u, { is_fixed: false })
    expect(await reagir(u, id)).toContain('/paguei')
    expect(await reagir(await amb.criarUsuario(), id)).toBe('')
    expect(await paga(occ)).toBe(0)
  })
})

describe('lembrete do que falta no checklist', () => {
  it('sai na hora escolhida, uma vez, só com o que falta; falha certa é refeita', async () => {
    const { enviarLembretesDeChecklist } = await import('../services/checklistReminder')
    const { processarReenvios } = await import('../services/reenvio')
    const criado = await u.api.post('/checklists', { name: 'Dia', send_time: 8, reminder_hour: 21, items: [{ text: 'Ler' }, { text: 'Correr' }] })
    expect(criado.data.reminder_hour).toBe(21)
    expect((await u.api.post('/checklists', { name: 'X', send_time: 8, reminder_hour: 8, items: [{ text: 'A' }, { text: 'B' }] })).status).toBe(400)
    await u.api.post('/checklists/send-now', { checklistId: criado.data.id })
    await amb.mandarMensagem(u, '/marcar ler')
    amb.waha.enviadas.length = 0

    amb.waha.falharCom = 422
    const erro = jest.spyOn(console, 'error').mockImplementation(() => {})
    await enviarLembretesDeChecklist(21)
    erro.mockRestore()
    amb.waha.falharCom = null
    await amb.pool.query('UPDATE message_retries SET next_attempt_at = NOW() - INTERVAL 1 MINUTE WHERE user_id = ?', [u.id])
    await processarReenvios()
    await enviarLembretesDeChecklist(21)
    expect(amb.waha.enviadas).toHaveLength(1)
    expect(amb.waha.enviadas[0].texto).toContain('Correr')
    expect(amb.waha.enviadas[0].texto).not.toContain('Ler')
  })
})

describe('agenda de vencimentos', () => {
  it('o link devolve as contas em aberto sem login', async () => {
    await u.api.post('/bills', { name: 'Internet', amount: 99, recurrence_type: 'once', due_date: somarDias(hoje, 5) })
    const criado = await u.api.post('/integracoes/agenda', {})
    const caminho = JSON.stringify(criado.data).match(/agd_[\w-]+(?:\.ics)?/)![0].replace(/\.ics$/, '')
    const ics = await amb.clienteSemLogin().get(`/agenda/${caminho}.ics`)
    expect(ics.data).toContain('Internet')
    // Gerar outro link derruba o anterior.
    await u.api.post('/integracoes/agenda', {})
    expect((await amb.clienteSemLogin().get(`/agenda/${caminho}.ics`)).status).toBe(404)
  })
})
