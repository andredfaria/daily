import axios, { AxiosInstance } from 'axios'
import { iniciarAmbiente, Ambiente, Usuario } from './ambiente'

let amb: Ambiente
beforeAll(async () => { amb = await iniciarAmbiente() })
afterAll(async () => { await amb.encerrar() })

const linhas = async (sql: string, p: any[] = []): Promise<any[]> => ((await amb.pool.query(sql, p)) as any)[0]
const http = (headers: Record<string, string> = {}): AxiosInstance =>
  axios.create({ baseURL: `${amb.url}/api`, headers, validateStatus: () => true })
const codigoDe = async (numero: string): Promise<string> =>
  (await linhas('SELECT code FROM otp_codes WHERE phone_number = ? ORDER BY created_at DESC LIMIT 1', [numero]))[0].code
const cookieDe = (r: { headers: any }): string => String(r.headers['set-cookie']?.[0] ?? '')

describe('sessão no cookie', () => {
  const numero = '5511955554444'
  let cookie: string

  it('entrar grava o cookie HttpOnly e não devolve o token', async () => {
    await http().post('/auth/request-otp', { phone: numero })
    const r = await http({ 'X-Forwarded-Proto': 'https' }).post('/auth/verify-otp', { phone: numero, code: await codigoDe(numero) })
    expect(r.status).toBe(200)
    expect(r.data.token).toBeUndefined()
    expect(r.data.user).toMatchObject({ whatsapp_number: numero, is_admin: false, onboarding_completed: 0 })
    const gravado = cookieDe(r)
    expect(gravado).toMatch(/^rotina_sessao=[\w-]{43}; Max-Age=7776000; Path=\/api; .*HttpOnly; Secure; SameSite=Strict$/)
    cookie = gravado.split(';')[0]
  })

  it('o cookie abre as rotas; gravar exige o cabeçalho do app', async () => {
    expect((await http({ Cookie: cookie }).get('/auth/me')).status).toBe(200)
    const gasto = { amount: 10, description: 'Café' }
    expect((await http({ Cookie: cookie }).post('/expenses', gasto)).status).toBe(403)
    expect((await http({ Cookie: cookie, 'X-Rotina': '1' }).post('/expenses', gasto)).status).toBe(201)
  })

  it('renova o prazo do cookie junto com o da sessão', async () => {
    expect(cookieDe(await http({ Cookie: cookie }).get('/auth/me'))).toBe('')
    await amb.pool.query('UPDATE sessions SET last_used_at = DATE_SUB(NOW(), INTERVAL 2 HOUR)')
    expect(cookieDe(await http({ Cookie: cookie }).get('/auth/me'))).toContain('Max-Age=7776000')
  })

  it('token guardado no navegador vira cookie', async () => {
    const ana = await amb.criarUsuario()
    const r = await ana.api.post('/auth/cookie')
    expect(r.status).toBe(204)
    expect(cookieDe(r)).toContain(`rotina_sessao=${ana.token}`)
    // Token inválido com um cookie bom não pode trocar o cookie bom.
    const misto = await http({ Cookie: cookie, Authorization: 'Bearer undefined' }).post('/auth/cookie')
    expect(misto.status).toBe(204)
    expect(cookieDe(misto)).toBe('')
  })

  it('sair apaga a sessão e o cookie', async () => {
    const r = await http({ Cookie: cookie, 'X-Rotina': '1' }).post('/auth/logout')
    expect(r.status).toBe(200)
    expect(cookieDe(r)).toMatch(/^rotina_sessao=; /)
    expect((await http({ Cookie: cookie }).get('/auth/me')).status).toBe(401)
  })
})

describe('troca de número', () => {
  let bia: Usuario
  const novo = '5521988887777'
  beforeAll(async () => { bia = await amb.criarUsuario({ name: 'Bia' }) })

  it('o PATCH não troca o número', async () => {
    expect((await bia.api.patch('/users/me', { whatsapp_number: novo })).status).toBe(400)
    expect((await bia.api.patch('/users/me', { name: 'Bia S.', whatsapp_number: bia.numero })).status).toBe(200)
  })

  it('o código vai para o número novo e não serve para entrar', async () => {
    expect((await bia.api.post('/users/me/numero', { numero: bia.numero })).status).toBe(400)
    expect((await bia.api.post('/users/me/numero', { numero: novo })).status).toBe(200)
    expect(amb.waha.enviadas.at(-1)).toMatchObject({ chatId: `${novo}@c.us`, texto: 'Código para usar este número no Rotina:' })
    const code = await codigoDe(novo)
    expect((await http().post('/auth/verify-otp', { phone: novo, code })).status).toBe(401)
    expect((await bia.api.post('/users/me/numero/confirmar', { numero: novo, codigo: '000000' })).status).toBe(422)

    const r = await bia.api.post('/users/me/numero/confirmar', { numero: novo, codigo: code })
    expect(r.data).toEqual({ whatsapp_number: novo })
    expect((await bia.api.get('/users/me')).data.whatsapp_number).toBe(novo)
    // O código foi gasto.
    expect((await bia.api.post('/users/me/numero/confirmar', { numero: novo, codigo: code })).status).toBe(422)
  })

  it('avisa o número antigo', async () => {
    for (let i = 0; i < 50 && amb.waha.enviadas.at(-1)?.chatId !== `${bia.numero}@c.us`; i++) await new Promise((ok) => setTimeout(ok, 20))
    expect(amb.waha.enviadas.at(-1)?.texto).toContain('termina em 7777')
  })

  it('número de outra conta é recusado, só depois do código', async () => {
    const outra = await amb.criarUsuario()
    expect((await bia.api.post('/users/me/numero', { numero: outra.numero })).status).toBe(200)
    const r = await bia.api.post('/users/me/numero/confirmar', { numero: outra.numero, codigo: await codigoDe(outra.numero) })
    expect(r.status).toBe(409)
    expect((await bia.api.get('/users/me')).data.whatsapp_number).toBe(novo)
  })
})

describe('meus dados', () => {
  let caio: Usuario
  let dora: Usuario

  beforeAll(async () => {
    caio = await amb.criarUsuario({ name: 'Caio' })
    dora = await amb.criarUsuario({ name: 'Dora' })
    for (const u of [caio, dora]) {
      await u.api.post('/expenses', { amount: 32.5, description: `=Almoço; de ${u === caio ? 'Caio' : 'Dora'}`, category: 'restaurante', spent_on: '2026-12-01' })
      await u.api.post('/bills', { name: 'Internet', amount: 100, recurrence_type: 'monthly', recurrence_day_of_month: 10, category: 'casa' })
      await u.api.post('/diario', { text: 'Dia bom', entry_date: '2026-12-02' })
    }
    const [conta] = (await caio.api.get('/bills')).data
    await caio.api.post(`/bills/${conta.id}/payment-methods`, { type: 'pix', pix_key_type: 'email', pix_key: 'pix@exemplo.com' })
  })

  it('toda tabela de usuário está no backup ou foi deixada de fora de propósito', async () => {
    const { TABELAS_DO_BACKUP, FORA_DO_BACKUP } = await import('../services/exportacao')
    const comUserId = (await linhas(
      `SELECT DISTINCT TABLE_NAME AS t FROM information_schema.COLUMNS WHERE table_schema = DATABASE() AND COLUMN_NAME = 'user_id'`)).map((r) => r.t)
    const conhecidas = [...TABELAS_DO_BACKUP.filter((t) => !t.via).map((t) => t.tabela), ...FORA_DO_BACKUP]
    expect(comUserId.sort()).toEqual(conhecidas.sort())
  })

  it('o backup traz o que é da pessoa, com tipos certos, e nada de outra', async () => {
    const r = await caio.api.get('/users/me/exportar')
    expect(r.status).toBe(200)
    expect(r.headers['content-disposition']).toMatch(/attachment; filename="rotina-backup-\d{4}-\d{2}-\d{2}\.json"/)
    const { conta, dados } = r.data
    expect(conta).toMatchObject({ name: 'Caio', is_active: true, notification_time: expect.any(Number) })
    expect(conta.is_admin).toBeUndefined()
    expect(dados.gastos).toHaveLength(1)
    expect(dados.gastos[0]).toMatchObject({ amount: 32.5, spent_on: '2026-12-01', category: 'restaurante' })
    expect(dados.gastos[0].user_id).toBeUndefined()
    expect(dados.contas[0]).toMatchObject({ name: 'Internet', is_fixed: true })
    expect(dados.contas_vencimentos.length).toBeGreaterThan(5)
    expect(dados.contas_formas_de_pagamento[0].pix_key).toBe('pix@exemplo.com')
    expect(JSON.stringify(r.data)).not.toContain('Dora')
  })

  it('cada CSV abre com cabeçalho e dados formatados', async () => {
    const { CONJUNTOS } = await import('../services/exportacao')
    for (const conjunto of Object.keys(CONJUNTOS)) {
      const r = await caio.api.get(`/users/me/exportar/${conjunto}`)
      expect([conjunto, r.status]).toEqual([conjunto, 200])
      expect(r.data.replace('\uFEFF', '').split('\r\n')[0]).toBe(CONJUNTOS[conjunto].colunas.join(';'))
    }
    const gastos = (await caio.api.get('/users/me/exportar/gastos')).data
    expect(gastos).toContain(`01/12/2026;"'=Almoço; de Caio";Restaurante;32,5;Gasto;App;;`)
    expect((await caio.api.get('/users/me/exportar/contas')).data).toContain('Internet;Casa;100;Sim;Mensal;dia 10;;Sim;')
    expect((await caio.api.get('/users/me/exportar/toString')).status).toBe(404)
  })

  it('apagar a conta exige a palavra e leva tudo, só daquela pessoa', async () => {
    expect((await caio.api.delete('/users/me')).status).toBe(400)
    expect((await caio.api.delete('/users/me', { data: { confirmacao: 'apagar' } })).status).toBe(204)
    expect((await caio.api.get('/auth/me')).status).toBe(401)
    for (const t of ['users WHERE id', 'expenses WHERE user_id', 'bills WHERE user_id', 'journal_entries WHERE user_id', 'activity_log WHERE user_id']) {
      expect([t, (await linhas(`SELECT COUNT(*) AS n FROM ${t} = ?`, [caio.id]))[0].n]).toEqual([t, 0])
    }
    expect((await dora.api.get('/bills')).data).toHaveLength(1)
  })

  it('administrador não se apaga pelo app', async () => {
    const adm = await amb.criarUsuario({ is_admin: true })
    expect((await adm.api.delete('/users/me', { data: { confirmacao: 'APAGAR' } })).status).toBe(409)
  })
})
