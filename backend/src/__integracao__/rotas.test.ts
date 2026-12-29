import axios from 'axios'
import { iniciarAmbiente, Ambiente, Usuario } from './ambiente'
import { formatDateSaoPaulo } from '../services/assetMath'
import { diaDaSemana, instanteSP, somarDias, ultimoDiaDoMes } from '../services/datas'

let amb: Ambiente
let ana: Usuario
let bia: Usuario
const hoje = formatDateSaoPaulo(new Date())
const mes = hoje.slice(0, 7)

beforeAll(async () => {
  amb = await iniciarAmbiente()
  ana = await amb.criarUsuario({ name: 'Ana' })
  bia = await amb.criarUsuario({ name: 'Bia' })
})
afterAll(async () => { await amb.encerrar() })

const linhas = async (sql: string, p: any[] = []): Promise<any[]> => ((await amb.pool.query(sql, p)) as any)[0]
const anonimo = () => axios.create({ baseURL: `${amb.url}/api`, validateStatus: () => true })

describe('login por OTP', () => {
  it('manda o código, recusa errado e abre sessão com o certo', async () => {
    const http = anonimo()
    const numero = '5511977776666'
    expect((await http.post('/auth/request-otp', { phone: numero })).status).toBe(200)
    const [{ code }] = await linhas('SELECT code FROM otp_codes ORDER BY created_at DESC LIMIT 1')
    expect(JSON.stringify(amb.waha.enviadas.at(-1)?.corpo)).toContain(code)

    const errado = code === '000000' ? '111111' : '000000'
    expect((await http.post('/auth/verify-otp', { phone: numero, code: errado })).status).toBeGreaterThanOrEqual(400)
    const ok = await http.post('/auth/verify-otp', { phone: numero, code })
    expect(ok.status).toBe(200)

    // O código no log de atividade sai mascarado.
    const [log] = await linhas(`SELECT detail FROM activity_log WHERE kind = 'msg_enviada' AND ref = 'otp' LIMIT 1`)
    expect(log.detail).not.toContain(code)
  })

  it('sem sessão responde 401', async () => {
    expect((await anonimo().get('/bills')).status).toBe(401)
  })
})

describe('contas', () => {
  it('cria com vencimentos, paga, e o fechamento acompanha', async () => {
    const criada = await ana.api.post('/bills', {
      name: 'Internet', amount: 100, recurrence_type: 'monthly', recurrence_day_of_month: 10, category: 'casa',
    })
    expect(criada.status).toBe(201)
    const [conta] = (await ana.api.get('/bills')).data
    expect(conta.ocorrencia_atual.due_date.slice(0, 7)).toBe(mes)

    expect((await ana.api.post(`/occurrences/${conta.ocorrencia_atual.id}/pagar`)).status).toBe(200)
    let fechamento = (await ana.api.get(`/analytics/bills-month?mes=${mes}`)).data
    expect(fechamento).toMatchObject({ pago: 100, aberto: 0, qtdPagas: 1 })

    await ana.api.delete(`/occurrences/${conta.ocorrencia_atual.id}/pagar`)
    fechamento = (await ana.api.get(`/analytics/bills-month?mes=${mes}`)).data
    expect(fechamento).toMatchObject({ pago: 0, aberto: 100 })
  })

  it('conta de uma vez só já nasce com o vencimento', async () => {
    const r = await ana.api.post('/bills', { name: 'IPVA', amount: 900, recurrence_type: 'once', due_date: hoje })
    expect(r.data._warning).toBeUndefined()
    const ocorrencias = await linhas(
      `SELECT DATE_FORMAT(due_date, '%Y-%m-%d') AS d FROM bill_occurrences WHERE bill_id = ?`, [r.data.id])
    expect(ocorrencias).toEqual([{ d: hoje }])
  })

  it('corpo inválido é 400 com frase, não 500', async () => {
    const longo = await ana.api.post('/bills', { name: 'x'.repeat(300), amount: 1, recurrence_type: 'once', due_date: hoje })
    expect([longo.status, longo.data.error]).toEqual([400, 'name: no máximo 255 caracteres'])
    const data = await ana.api.post('/bills', { name: 'x', amount: 1, recurrence_type: 'once', due_date: '2026-02-31' })
    expect(data.status).toBe(400)
  })
})

describe('lembrete de vencimento', () => {
  it('a data sai sem hora nem fuso e a prévia é a mensagem enviada', async () => {
    const caio = await amb.criarUsuario({ name: 'Caio' })
    const criada = await caio.api.post('/bills', {
      name: 'Energia', amount: 90, recurrence_type: 'once', due_date: hoje, category: 'casa', is_fixed: false,
    })
    expect(criada.status).toBe(201)
    await caio.api.post(`/bills/${criada.data.id}/payment-methods`, {
      type: 'pix', pix_key_type: 'email', pix_key: 'energia@exemplo.com', is_primary: true,
    })
    const [vencimento] = (await caio.api.get('/occurrences/upcoming')).data
    expect(vencimento.due_date).toBe(hoje)

    await caio.api.post('/notifications/materialize')
    const [agendado] = (await caio.api.get('/notifications?upcoming=true')).data
    expect(agendado).toMatchObject({ due_date: hoje, scheduled_for: hoje, status: 'scheduled' })
    expect(agendado.preview).toContain('Vencimento: *hoje')
    expect(agendado.preview).toContain('energia@exemplo.com')

    expect((await caio.api.post('/notifications/dispatch')).data).toMatchObject({ sent: 1 })
    const [enviado] = (await caio.api.get('/notifications?history=true')).data
    expect(enviado.message_body).toBe(agendado.preview)
  })
})

describe('às 22h30, com o servidor em UTC já no dia seguinte', () => {
  // Só o relógio é falso: banco e rede seguem de verdade.
  const as2230 = (data: string) => jest.useFakeTimers({
    now: instanteSP(data, '22:30'),
    doNotFake: [
      'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate',
      'nextTick', 'queueMicrotask', 'performance', 'hrtime',
    ],
  })
  afterEach(() => { jest.useRealTimers() })

  it('conta semanal que vence amanhã não pula para a outra semana', async () => {
    as2230(hoje)
    const amanha = somarDias(hoje, 1)
    const r = await ana.api.post('/bills', {
      name: 'Feira', amount: 60, recurrence_type: 'weekly', recurrence_day_of_week: diaDaSemana(amanha),
    })
    const [{ primeira }] = await linhas(
      `SELECT DATE_FORMAT(MIN(due_date), '%Y-%m-%d') AS primeira FROM bill_occurrences WHERE bill_id = ?`, [r.data.id])
    expect(primeira).toBe(amanha)
  })

  it('mudar o valor da conta alcança o vencimento de hoje', async () => {
    const r = await ana.api.post('/bills', { name: 'Faxina', amount: 100, recurrence_type: 'once', due_date: hoje })
    as2230(hoje)
    expect((await ana.api.patch(`/bills/${r.data.id}`, { amount: 120 })).status).toBe(200)
    const [{ amount }] = await linhas('SELECT amount FROM bill_occurrences WHERE bill_id = ?', [r.data.id])
    expect(Number(amount)).toBe(120)
  })

  it('no último dia do mês, a análise ainda é deste mês', async () => {
    const ver = async (rota: string) => (await ana.api.get(`/analytics/${rota}`)).data
    const fechamento = await ver('budget') // o IPVA vence hoje: o mês que vem dá outro total
    as2230(ultimoDiaDoMes(mes))
    const este = { ano: Number(mes.slice(0, 4)), mes: Number(mes.slice(5)) }
    expect({
      fechamento: await ver('budget'),
      projecao: (await ver('projection?months=1')).meses,
      historico: (await ver('history?months=1')).meses,
      categorias: await ver('by-category'),
    }).toMatchObject({
      fechamento, projecao: [este], historico: [este], categorias: { from: `${mes}-01`, to: ultimoDiaDoMes(mes) },
    })
  })
})

describe('gastos', () => {
  it('anota, edita e apaga pelo app', async () => {
    expect((await ana.api.post('/expenses', { amount: '45,90', description: 'mercado' })).status).toBe(201)
    let r = (await ana.api.get(`/expenses?month=${mes}`)).data
    expect(r).toMatchObject({ total: 45.9 })
    expect(r.gastos[0].category).toBe('alimentação')

    await ana.api.patch(`/expenses/${r.gastos[0].id}`, { amount: 50 })
    r = (await ana.api.get(`/expenses?month=${mes}`)).data
    expect(r.total).toBe(50)
    expect((await ana.api.delete(`/expenses/${r.gastos[0].id}`)).status).toBe(200)
  })

  it('/gasto pelo WhatsApp grava uma vez mesmo com reentrega do webhook', async () => {
    const id = 'mensagem-repetida'
    await amb.mandarMensagem(ana, '/gasto 30 padaria', { id })
    await amb.mandarMensagem(ana, '/gasto 30 padaria', { id })
    const gastos = await linhas(`SELECT amount FROM expenses WHERE user_id = ? AND source = 'whatsapp'`, [ana.id])
    expect(gastos).toHaveLength(1)
  })
})

describe('isolamento entre usuários', () => {
  it('ninguém lê, edita nem apaga o que é do outro', async () => {
    const [conta] = (await ana.api.get('/bills')).data
    await ana.api.post('/expenses', { amount: 10, description: 'café' })
    const gasto = (await ana.api.get('/expenses')).data.gastos[0]

    expect((await bia.api.get('/bills')).data).toEqual([])
    expect((await bia.api.get(`/bills/${conta.id}`)).status).toBe(404)
    expect((await bia.api.patch(`/bills/${conta.id}`, { amount: 1 })).status).toBe(404)
    expect((await bia.api.delete(`/bills/${conta.id}`)).status).toBe(404)
    expect((await bia.api.post(`/occurrences/${conta.ocorrencia_atual.id}/pagar`)).status).toBe(404)
    expect((await bia.api.patch(`/expenses/${gasto.id}`, { amount: 1 })).status).toBe(404)
    expect((await bia.api.delete(`/expenses/${gasto.id}`)).status).toBe(404)
    expect((await bia.api.get('/admin/saude')).status).toBe(403)
  })
})

describe('erros e limites', () => {
  it('JSON quebrado é 400 e rota inexistente é 404', async () => {
    const quebrado = await axios.post(`${amb.url}/api/bills`, '{"a":', {
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ana.token}` }, validateStatus: () => true,
    })
    expect([quebrado.status, quebrado.data.error]).toEqual([400, 'Requisição inválida'])
    expect((await ana.api.get('/nao-existe')).status).toBe(404)
  })

  it('limite é por usuário', async () => {
    const antes = process.env.RATE_LIMIT_POR_MINUTO
    process.env.RATE_LIMIT_POR_MINUTO = '5'
    try {
      const caio = await amb.criarUsuario()
      const status: number[] = []
      for (let i = 0; i < 7; i++) status.push((await caio.api.get('/users/me')).status)
      expect(status.filter((s) => s === 429).length).toBeGreaterThan(0)
      const davi = await amb.criarUsuario()
      expect((await davi.api.get('/users/me')).status).toBe(200)
    } finally {
      process.env.RATE_LIMIT_POR_MINUTO = antes
    }
  })

  it('painel de saúde responde para o admin', async () => {
    const adm = await amb.criarUsuario({ is_admin: true })
    const r = await adm.api.get('/admin/saude')
    expect(r.status).toBe(200)
    expect(r.data.envios.find((e: any) => e.tipo === 'otp')).toMatchObject({ ok: 1, falha: 0 })
  })
})
