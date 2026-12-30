import { iniciarAmbiente, Ambiente, Usuario } from './ambiente'
import { formatDateSaoPaulo } from '../services/assetMath'

let amb: Ambiente
let camila: Usuario
let rafa: Usuario
let bia: Usuario
const hoje = formatDateSaoPaulo(new Date())
const mes = hoje.slice(0, 7)

beforeAll(async () => {
  amb = await iniciarAmbiente()
  camila = await amb.criarUsuario({ name: 'Camila Souza' })
  rafa = await amb.criarUsuario({ name: 'Rafa Lima' })
  bia = await amb.criarUsuario({ name: 'Bia' })
})
afterAll(async () => { await amb.encerrar() })

const linhas = async (sql: string, p: any[] = []): Promise<any[]> => ((await amb.pool.query(sql, p)) as any)[0]
const contasDe = async (u: Usuario): Promise<any[]> => (await u.api.get('/bills')).data
const contaDe = async (u: Usuario, nome: string): Promise<any> => (await contasDe(u)).find((c) => c.name === nome)
const nomes = async (u: Usuario): Promise<string[]> => (await contasDe(u)).map((c) => c.name).sort()
const pessoas = async (u: Usuario): Promise<string[] | undefined> => (await u.api.get('/grupo')).data?.pessoas.map((p: any) => p.nome)
const mesDe = async (u: Usuario): Promise<any> => (await u.api.get(`/analytics/bills-month?mes=${mes}`)).data
const criar = async (u: Usuario, campos: Record<string, unknown>): Promise<any> => {
  const r = await u.api.post('/bills', { amount: 100, recurrence_type: 'once', due_date: hoje, ...campos })
  expect(r.status).toBe(201)
  return r.data
}
const juntar = async (dona: Usuario, convidado: Usuario): Promise<void> => {
  const { codigo } = (await dona.api.post('/grupo/convite')).data
  expect((await convidado.api.post('/grupo/entrar', { codigo })).status).toBe(200)
}

describe('convite', () => {
  it('compartilhar exige um grupo, e o grupo nasce no convite', async () => {
    const luz = await criar(camila, { name: 'Luz', is_fixed: false })
    const semGrupo = await camila.api.patch(`/bills/${luz.id}`, { shared: true })
    expect([semGrupo.status, semGrupo.data.error]).toEqual([400, 'Convide alguém em Configurações antes de compartilhar contas'])
    expect((await camila.api.get('/grupo')).data).toBeNull()

    const { codigo } = (await camila.api.post('/grupo/convite')).data
    // O banco não guarda o código, e dá para compartilhar enquanto o convite espera resposta.
    expect(JSON.stringify(await linhas('SELECT * FROM households'))).not.toContain(codigo)
    expect((await camila.api.patch(`/bills/${luz.id}`, { shared: true })).data).toMatchObject({ shared: true, owner_name: null })

    expect((await rafa.api.get(`/grupo/convite/${codigo}`)).data).toEqual({ pessoas: ['Camila'] })
    expect((await camila.api.post('/grupo/entrar', { codigo })).status).toBe(409)
    expect((await rafa.api.post('/grupo/entrar', { codigo })).data).toMatchObject({
      pessoas: [{ nome: 'Camila', eu: false }, { nome: 'Rafa', eu: true }], convite_ate: null, posso_tirar: false,
    })
    // Vale uma vez.
    expect((await bia.api.post('/grupo/entrar', { codigo })).status).toBe(404)
  })

  it('um convite novo derruba o anterior, e o vencido não abre', async () => {
    const velho = (await camila.api.post('/grupo/convite')).data.codigo
    const novo = (await camila.api.post('/grupo/convite')).data.codigo
    expect((await bia.api.get(`/grupo/convite/${velho}`)).status).toBe(404)
    expect((await bia.api.get(`/grupo/convite/${novo}`)).status).toBe(200)
    await amb.pool.query('UPDATE households SET invite_expires_at = ?', [new Date(Date.now() - 60_000)])
    expect((await bia.api.get(`/grupo/convite/${novo}`)).status).toBe(404)
    await camila.api.delete('/grupo/convite')
    expect(await pessoas(camila)).toEqual(['Camila', 'Rafa'])
  })

  it('quem já divide contas com alguém precisa sair antes de entrar em outro', async () => {
    const { codigo } = (await bia.api.post('/grupo/convite')).data
    expect((await rafa.api.post('/grupo/entrar', { codigo })).status).toBe(409)
    expect(await pessoas(rafa)).toEqual(['Camila', 'Rafa'])
    await bia.api.delete('/grupo/convite')
    expect((await bia.api.get('/grupo')).data).toBeNull()
  })
})

describe('o que cada pessoa vê e muda', () => {
  it('só a conta compartilhada aparece, com o nome de quem cadastrou', async () => {
    const categoria = (await camila.api.post('/expenses/categories', { name: 'Chácara' })).data.find((c: any) => c.nome === 'Chácara')
    const luz = await contaDe(camila, 'Luz')
    await camila.api.patch(`/bills/${luz.id}`, { category: categoria.key })
    await camila.api.post(`/bills/${luz.id}/payment-methods`, { type: 'pix', pix_key_type: 'email', pix_key: 'luz@exemplo.com', is_primary: true })
    await criar(camila, { name: 'Terapia' })

    expect(await nomes(rafa)).toEqual(['Luz'])
    const vista = await contaDe(rafa, 'Luz')
    // A categoria criada pela Camila não existe para o Rafa.
    expect(vista).toMatchObject({ shared: true, owner_name: 'Camila', category: 'outro' })
    expect(vista.payment_methods[0].pix_key).toBe('luz@exemplo.com')
    expect(vista).not.toHaveProperty('household_id')
    expect(await contaDe(camila, 'Luz')).toMatchObject({ shared: true, owner_name: null, category: categoria.key })
    expect((await rafa.api.get('/occurrences/upcoming')).data.map((o: any) => o.bill_name)).toEqual(['Luz de Camila'])
    expect(await contasDe(bia)).toEqual([])
  })

  it('só quem cadastrou edita, apaga e muda o compartilhamento', async () => {
    const { id } = await contaDe(rafa, 'Luz')
    expect((await rafa.api.get(`/bills/${id}`)).status).toBe(404)
    expect((await rafa.api.patch(`/bills/${id}`, { shared: false })).status).toBe(404)
    expect((await rafa.api.delete(`/bills/${id}`)).status).toBe(404)
    expect((await rafa.api.get(`/bills/${id}/payment-methods`)).status).toBe(404)
  })

  it('a paga conta para quem pagou, e a em aberto para quem cadastrou', async () => {
    const { ocorrencia_atual: o } = await contaDe(rafa, 'Luz')
    expect((await bia.api.post(`/occurrences/${o.id}/pagar`)).status).toBe(404)
    expect(await mesDe(camila)).toMatchObject({ pago: 0, aberto: 200 })

    const paga = await rafa.api.post(`/occurrences/${o.id}/pagar`, { amount: 187.4 })
    expect(paga.data).toMatchObject({ amount: 187.4, paid_by_name: null })
    // Camila estava com a tela aberta e tocou em pagar: continua sendo do Rafa, com o valor dele.
    const repetida = await camila.api.post(`/occurrences/${o.id}/pagar`, { amount: 1 })
    expect(repetida.data).toMatchObject({ amount: 187.4, paid_by_name: 'Rafa' })
    expect((await contaDe(camila, 'Luz')).ocorrencia_atual.paid_by_name).toBe('Rafa')

    expect(await mesDe(rafa)).toMatchObject({ pago: 187.4, aberto: 0 })
    expect(await mesDe(camila)).toMatchObject({ pago: 0, aberto: 100 })
    expect((await linhas('SELECT category FROM bill_payments WHERE user_id = ?', [rafa.id]))).toEqual([{ category: 'outro' }])

    // As somas dos dois juntos contam a conta uma vez só.
    const total = async (u: Usuario) => [
      (await u.api.get('/analytics/history?months=1')).data.meses[0].total,
      (await u.api.get(`/planejamento/saldo?mes=${mes}`)).data.contas.total,
    ]
    expect(await total(rafa)).toEqual([187.4, 187.4])
    expect(await total(camila)).toEqual([100, 100])
  })

  it('o pagamento é corrigido por quem pagou ou por quem cadastrou', async () => {
    const { ocorrencia_atual: o } = await contaDe(rafa, 'Luz')
    expect((await camila.api.patch(`/occurrences/${o.id}`, { amount: 190 })).status).toBe(200)
    expect(await mesDe(rafa)).toMatchObject({ pago: 190 })
    expect((await camila.api.delete(`/occurrences/${o.id}/pagar`)).data).toMatchObject({ paid_at: null, paid_by_name: null })

    await camila.api.post(`/occurrences/${o.id}/pagar`)
    expect((await rafa.api.delete(`/occurrences/${o.id}/pagar`)).status).toBe(403)
    expect((await rafa.api.patch(`/occurrences/${o.id}`, { amount: 5 })).status).toBe(403)
    await camila.api.delete(`/occurrences/${o.id}/pagar`)
  })
})

describe('WhatsApp', () => {
  it('o lembrete vai para os dois, uma vez para cada', async () => {
    const { materializeForUser } = await import('../services/notificationMaterializer')
    const { runDispatchForUser } = await import('../dispatcher')
    amb.waha.enviadas.length = 0
    for (const u of [camila, rafa, bia, camila, rafa]) {
      await materializeForUser(u.id, hoje)
      await runDispatchForUser(u.id)
    }
    const da = (u: Usuario) => amb.waha.enviadas.filter((e) => e.chatId?.startsWith(u.numero)).map((e) => e.texto!)
    expect(da(camila)).toHaveLength(2) // Luz e Terapia
    expect(da(rafa)).toHaveLength(1)
    expect(da(rafa)[0]).toContain('Conta: *Luz de Camila*')
    expect(da(rafa)[0]).toContain('luz@exemplo.com')
    expect(da(rafa)[0]).toContain('/paguei Luz de Camila')
    expect(da(bia)).toHaveLength(0)
    expect((await rafa.api.get('/notifications?history=true')).data.map((n: any) => n.bill_name)).toEqual(['Luz de Camila'])
  })

  it('/contas, /paguei e /desfazer valem para a conta compartilhada', async () => {
    expect(await amb.mandarMensagem(rafa, '/contas')).toContain('Luz de Camila')
    expect(await amb.mandarMensagem(rafa, '/contas')).not.toContain('Terapia')
    expect(await amb.mandarMensagem(rafa, '/paguei luz 150')).toContain('Luz de Camila paga (R$ 150,00')
    expect(await amb.mandarMensagem(camila, '/paguei luz 150')).toMatch(/^Luz já estava paga em \d\d\/\d\d por Rafa\.$/)
    // O último pagamento por comando foi do Rafa: a Camila não tem o que desfazer.
    expect(await amb.mandarMensagem(camila, '/desfazer')).toContain('Não há nada para desfazer')
    expect(await amb.mandarMensagem(rafa, '/desfazer')).toContain('voltou para em aberto')
    expect((await contaDe(camila, 'Luz')).ocorrencia_atual.paid_at).toBeNull()
  })

  it('com uma conta de mesmo nome, /paguei prefere a própria', async () => {
    const minha = await criar(rafa, { name: 'Luz' })
    expect(await amb.mandarMensagem(rafa, '/paguei luz')).toContain('Luz paga (R$ 100,00')
    expect((await contaDe(camila, 'Luz')).ocorrencia_atual.paid_at).toBeNull()
    await amb.mandarMensagem(rafa, '/desfazer')
    await rafa.api.delete(`/bills/${minha.id}`)
  })
})

describe('fim do compartilhamento', () => {
  const agendadas = async (u: Usuario) => (await u.api.get('/notifications?upcoming=true')).data.length

  it('deixar de compartilhar tira a conta e os lembretes agendados dos outros', async () => {
    await amb.pool.query('DELETE FROM notifications')
    await rafa.api.post('/notifications/materialize?days=1')
    expect(await agendadas(rafa)).toBe(1)
    const luz = await contaDe(camila, 'Luz')
    await camila.api.patch(`/bills/${luz.id}`, { shared: false })
    expect(await agendadas(rafa)).toBe(0)
    expect(await contasDe(rafa)).toEqual([])
    await camila.api.patch(`/bills/${luz.id}`, { shared: true })
  })

  it('um lembrete que sobrou na fila é conferido na hora de sair', async () => {
    const luz = await contaDe(camila, 'Luz')
    await rafa.api.post('/notifications/materialize?days=1')
    await amb.pool.query('UPDATE bills SET household_id = NULL WHERE id = ?', [luz.id])
    amb.waha.enviadas.length = 0
    expect((await rafa.api.post('/notifications/dispatch')).data).toMatchObject({ sent: 0, skipped: 1 })
    expect(amb.waha.enviadas).toHaveLength(0)
    await camila.api.patch(`/bills/${luz.id}`, { shared: true })
  })

  it('só quem está há mais tempo tira os outros; quem sai leva as próprias contas', async () => {
    await juntar(rafa, bia)
    const [idCamila, , idBia] = [camila.id, rafa.id, bia.id]
    expect((await rafa.api.delete(`/grupo/pessoas/${idBia}`)).status).toBe(403)
    expect((await rafa.api.delete(`/grupo/pessoas/${idCamila}`)).status).toBe(403)

    await criar(bia, { name: 'Gás', shared: true })
    expect(await nomes(camila)).toEqual(['Gás', 'Luz', 'Terapia'])
    expect((await camila.api.delete(`/grupo/pessoas/${idBia}`)).status).toBe(204)
    expect(await nomes(camila)).toEqual(['Luz', 'Terapia'])
    expect(await contasDe(bia)).toMatchObject([{ name: 'Gás', shared: false }])
    expect(await pessoas(camila)).toEqual(['Camila', 'Rafa'])
  })

  it('quando sobra uma pessoa o grupo acaba, e o que foi pago continua com quem pagou', async () => {
    const { ocorrencia_atual: o } = await contaDe(rafa, 'Luz')
    await rafa.api.post(`/occurrences/${o.id}/pagar`, { amount: 80 })
    expect((await rafa.api.delete(`/grupo/pessoas/${rafa.id}`)).status).toBe(204)

    expect((await camila.api.get('/grupo')).data).toBeNull()
    expect(await linhas('SELECT id FROM households')).toEqual([])
    expect(await contaDe(camila, 'Luz')).toMatchObject({ shared: false })
    expect(await contasDe(rafa)).toEqual([])
    expect(await mesDe(rafa)).toMatchObject({ pago: 80 })
    expect(await mesDe(camila)).toMatchObject({ pago: 0, aberto: 100 })
  })

  it('apagar a conta do app também desfaz o grupo', async () => {
    await juntar(camila, rafa)
    await camila.api.patch(`/bills/${(await contaDe(camila, 'Luz')).id}`, { shared: true })
    await criar(rafa, { name: 'Água', shared: true })
    expect(await nomes(camila)).toEqual(['Luz', 'Terapia', 'Água'])
    expect((await rafa.api.delete('/users/me', { data: { confirmacao: 'APAGAR' } })).status).toBe(204)
    expect((await camila.api.get('/grupo')).data).toBeNull()
    expect(await contasDe(camila)).toMatchObject([{ shared: false }, { shared: false }])
  })
})
