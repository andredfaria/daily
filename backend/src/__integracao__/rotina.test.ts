import { iniciarAmbiente, type Ambiente, type Usuario } from './ambiente'
import { instanteSP, relogioSP, somarDias } from '../services/datas'

let amb: Ambiente
let u: Usuario
const hoje = relogioSP(new Date()).data

beforeAll(async () => {
  amb = await iniciarAmbiente()
}, 60_000)

afterAll(async () => { await amb?.encerrar() })

beforeEach(async () => {
  u = await amb.criarUsuario()
  amb.waha.enviadas.length = 0
  amb.waha.falharCom = null
})

const votar = (pollId: string, opcoes: string[], timestamp: number) =>
  u.api.post('/webhooks/waha-poll', { event: 'poll.vote', payload: { poll: { id: pollId }, vote: { selectedOptions: opcoes, timestamp } } })

/** O webhook responde antes de gravar o voto. */
async function esperar<T>(ler: () => Promise<T>, pronto: (v: T) => boolean): Promise<T> {
  for (let i = 0; i < 60; i++) {
    const v = await ler()
    if (pronto(v)) return v
    await new Promise((ok) => setTimeout(ok, 25))
  }
  return ler()
}

describe('lembretes', () => {
  it('cria pelo comando e pela frase sem barra, lista e desfaz', async () => {
    const amanha = somarDias(hoje, 1)
    expect(await amb.mandarMensagem(u, '/lembrar ligar pro dentista amanhã às 9h')).toContain('Ligar pro dentista')
    expect(await amb.mandarMensagem(u, 'me lembra de tomar vitamina todo dia às 8h')).toContain('todo dia às 08:00')

    const { data } = await u.api.get('/lembretes')
    expect(data.proximos.map((l: any) => [l.texto, l.hora, l.rotulo])).toEqual(expect.arrayContaining([
      ['Ligar pro dentista', '09:00', ''], ['Tomar vitamina', '08:00', 'todo dia'],
    ]))
    expect(data.proximos.find((l: any) => l.texto === 'Ligar pro dentista').data).toBe(amanha)
    expect(await amb.mandarMensagem(u, '/lembretes')).toContain('Ligar pro dentista')

    expect(await amb.mandarMensagem(u, '/desfazer')).toContain('Apaguei o último lembrete')
    expect((await u.api.get('/lembretes')).data.proximos).toHaveLength(1)

    // O log de atividade não guarda o que a pessoa escreveu.
    const [log]: any = await amb.pool.query("SELECT detail FROM activity_log WHERE user_id = ? AND kind = 'msg_enviada'", [u.id])
    expect(JSON.stringify(log)).not.toContain('dentista')
  })

  it('conversa comum continua sem resposta', async () => {
    await amb.mandarMensagem(u, '/nota oi')
    amb.waha.enviadas.length = 0
    const pendente = amb.mandarMensagem(u, 'me lembrei de você hoje')
    expect(await pendente).toBe('')
  })

  it('envia o vencido uma vez, avança o recorrente e avisa quando saiu atrasado', async () => {
    const { enviarLembretesVencidos } = await import('../services/lembretes')
    await u.api.post('/lembretes', { texto: 'Pagar o aluguel', data: somarDias(hoje, 1), hora: '10:00' })
    await u.api.post('/lembretes', { texto: 'Regar as plantas', data: hoje, hora: '07:00', repeticao: { tipo: 'weekly', dias: [0, 1, 2, 3, 4, 5, 6] } })
    const [[unico]]: any = await amb.pool.query("SELECT id FROM reminders WHERE user_id = ? AND recurrence = 'once'", [u.id])
    const ha3h = new Date(Math.floor((Date.now() - 3 * 3_600_000) / 60_000) * 60_000)
    await amb.pool.query('UPDATE reminders SET next_at = ? WHERE id = ?', [ha3h, unico.id])
    await amb.pool.query("UPDATE reminders SET next_at = ? WHERE user_id = ? AND recurrence = 'daily'", [instanteSP(somarDias(hoje, -2), '07:00'), u.id])

    // Duas instâncias ao mesmo tempo: uma mensagem de cada só.
    await Promise.all([enviarLembretesVencidos(), enviarLembretesVencidos()])
    const textos = amb.waha.enviadas.map((e) => e.texto ?? '')
    expect(textos).toHaveLength(2)
    expect(textos.find((t) => t.includes('Pagar o aluguel'))).toContain(`às ${relogioSP(ha3h).hora}`)

    const { data } = await u.api.get('/lembretes')
    expect(data.enviados.map((l: any) => l.texto)).toEqual(['Pagar o aluguel'])
    // O de dois dias atrás não manda um por dia perdido: vai direto para o próximo.
    expect(data.proximos).toHaveLength(1)
    expect(new Date(data.proximos[0].quando).getTime()).toBeGreaterThan(Date.now())
  })

  it('falha certa entra na fila de reenvio e sai depois', async () => {
    const { enviarLembretesVencidos } = await import('../services/lembretes')
    const { processarReenvios } = await import('../services/reenvio')
    await u.api.post('/lembretes', { texto: 'Tirar o lixo', data: somarDias(hoje, 1), hora: '10:00' })
    await amb.pool.query('UPDATE reminders SET next_at = ? WHERE user_id = ?', [new Date(Date.now() - 1000), u.id])
    amb.waha.falharCom = 422
    jest.spyOn(console, 'error').mockImplementation(() => {})
    await enviarLembretesVencidos()
    expect(amb.waha.enviadas).toHaveLength(0)

    amb.waha.falharCom = null
    await amb.pool.query('UPDATE message_retries SET next_attempt_at = NOW() - INTERVAL 1 MINUTE WHERE user_id = ?', [u.id])
    await processarReenvios()
    expect(amb.waha.enviadas.map((e) => e.texto)).toEqual([expect.stringContaining('Tirar o lixo')])
    jest.restoreAllMocks()
  })

  it('recusa horário que passou e não mexe no lembrete de outra pessoa', async () => {
    const passado = await u.api.post('/lembretes', { texto: 'Tarde demais', data: somarDias(hoje, -1), hora: '10:00' })
    expect(passado.status).toBe(400)
    const { data } = await u.api.post('/lembretes', { texto: 'Meu', data: somarDias(hoje, 1), hora: '10:00' })
    const outro = await amb.criarUsuario()
    expect((await outro.api.delete(`/lembretes/${data.proximos[0].id}`)).status).toBe(404)
    expect((await outro.api.put(`/lembretes/${data.proximos[0].id}`, { texto: 'x', data: somarDias(hoje, 1), hora: '10:00' })).status).toBe(404)
  })
})

describe('diário', () => {
  it('junta notas, gastos e contas pagas por dia e pagina por onde há registro', async () => {
    expect(await amb.mandarMensagem(u, '/nota dormi bem, corri 5 km')).toContain('Guardei no diário')
    await u.api.post('/diario/notas', { texto: 'Nota antiga', data: somarDias(hoje, -40) })
    await u.api.post('/expenses', { description: 'Mercado', amount: 45.5, category: 'alimentação', spent_on: hoje })
    expect((await u.api.post('/diario/notas', { texto: 'do futuro', data: somarDias(hoje, 1) })).status).toBe(400)

    const { data } = await u.api.get('/diario')
    expect(data.dias).toHaveLength(1)
    expect(data.dias[0]).toMatchObject({ data: hoje, notas: [{ texto: 'dormi bem, corri 5 km', origem: 'whatsapp' }], gastos: { total: 45.5 } })
    expect(data.proximo).toBe(somarDias(hoje, -40))
    const antiga = (await u.api.get('/diario', { params: { ate: data.proximo } })).data
    expect(antiga.dias[0].notas[0].texto).toBe('Nota antiga')
    expect(antiga.proximo).toBeNull()

    expect((await u.api.get('/diario/notas', { params: { busca: 'corri' } })).data.map((n: any) => n.texto)).toEqual(['dormi bem, corri 5 km'])
    const outro = await amb.criarUsuario()
    expect((await outro.api.delete(`/diario/notas/${data.dias[0].notas[0].id}`)).status).toBe(404)

    expect(await amb.mandarMensagem(u, '/desfazer')).toContain('Apaguei a última nota')
    expect((await u.api.get('/diario')).data.dias[0].notas).toHaveLength(0)
  })
})

describe('checklist com metas em horários diferentes', () => {
  const criar = async (itens: any[]) => {
    const { data } = await u.api.post('/checklists', { name: 'Dia', send_time: 8, items: itens })
    return data.id as string
  }
  const doDia = async (id: string) => {
    const [[p]]: any = await amb.pool.query('SELECT * FROM checklist_daily_polls WHERE checklist_id = ? AND poll_date = ?', [id, hoje])
    return p
  }

  it('manda uma mensagem por horário e soma tudo em um registro do dia', async () => {
    const { sendPollsForHour } = await import('../services/checklistDispatcher')
    const id = await criar([
      { text: 'Academia', weekly_goal: 3 }, { text: 'Água' },
      { text: 'Ler', send_hour: 20 }, { text: 'Alongar', send_hour: 20 }, { text: 'Dormir cedo', send_hour: 22 },
    ])

    await sendPollsForHour(8)
    await sendPollsForHour(8)
    expect(amb.waha.enviadas.map((e) => e.enquete?.options)).toEqual([['Academia', 'Água']])
    expect(amb.waha.enviadas[0].enquete!.name).toBe('Dia (manhã)')
    // Só lista o que ainda vem: depois das 20h de verdade, esta linha não sai.
    if (Number(relogioSP(new Date()).hora.slice(0, 2)) < 20) expect(await amb.mandarMensagem(u, '/hoje')).toContain('Às 20h: Ler, Alongar')

    const [slotManha]: any = (await amb.pool.query('SELECT waha_poll_id FROM checklist_poll_slots ORDER BY created_at LIMIT 1') as any)[0]
    await votar(slotManha.waha_poll_id, ['Academia', 'Água'], 100)
    expect(await esperar(() => doDia(id), (p) => p.status === 'completed')).toMatchObject({ completed_count: 2, total_count: 2 })

    // Adianta uma da noite: a enquete das 20h sai sem ela, como mensagem.
    expect(await amb.mandarMensagem(u, '/marcar ler')).toContain('(3/3)')
    amb.waha.enviadas.length = 0
    await sendPollsForHour(20)
    expect(amb.waha.enviadas).toHaveLength(1)
    expect(amb.waha.enviadas[0].enquete).toBeUndefined()
    expect(amb.waha.enviadas[0].texto).toContain('/marcar Alongar')
    expect(await doDia(id)).toMatchObject({ completed_count: 3, total_count: 4, status: 'sent' })

    // Voto mais novo na enquete da manhã troca só as metas dela.
    await votar(slotManha.waha_poll_id, ['Água'], 200)
    await votar(slotManha.waha_poll_id, ['Academia'], 150)
    const depois = await esperar(() => doDia(id), (p) => p.completed_count === 2)
    expect(depois.selected_options).toEqual(expect.arrayContaining(['Água', 'Ler']))
    expect(depois.selected_options).toHaveLength(2)

    const marcado = await u.api.post(`/checklists/${id}/today/mark`, { itemText: 'Dormir cedo' })
    expect(marcado.data).toMatchObject({ completed_count: 3, total_count: 5 })
    expect((await u.api.post(`/checklists/${id}/today/mark`, { itemText: 'Inexistente' })).status).toBe(404)

    const { data } = await u.api.get('/checklists/dashboard', { params: { checklistId: id } })
    expect(data.todayInfo.later).toEqual([])
    expect(data.itemStats.find((s: any) => s.text === 'Academia')).toMatchObject({ weekly_goal: 3, week_done: 0 })
  })

  it('"enviar agora" manda o que falta, diz quando não há nada e force manda tudo de novo', async () => {
    const id = await criar([{ text: 'A' }, { text: 'B' }, { text: 'C', send_hour: 8 }])
    expect((await u.api.post('/checklists/send-now', { checklistId: id })).data).toMatchObject({ sent: 3, reason: null })
    expect((await u.api.post('/checklists/send-now', { checklistId: id })).data).toMatchObject({ sent: 0, reason: expect.stringContaining('já foram') })
    await u.api.post(`/checklists/${id}/today/mark`, { itemText: 'A' })
    expect((await u.api.post('/checklists/send-now', { checklistId: id, force: true })).data).toMatchObject({ sent: 3 })
    expect(await doDia(id)).toMatchObject({ completed_count: 0, total_count: 3 })
  })

  it('voto em enquete de antes dos horários continua valendo', async () => {
    const id = await criar([{ text: 'A' }, { text: 'B' }])
    await amb.pool.query(
      "INSERT INTO checklist_daily_polls (checklist_id, user_id, poll_date, waha_poll_id, total_count, status) VALUES (?, ?, ?, 'antiga-1', 2, 'sent')",
      [id, u.id, hoje],
    )
    await votar('antiga-1', ['A'], 10)
    expect(await esperar(() => doDia(id), (p) => p.completed_count === 1)).toMatchObject({ selected_options: ['A'], total_count: 2 })
  })

  it('recusa horário e meta fora da faixa e copia os dois ao duplicar', async () => {
    const corpo = (item: any) => ({ name: 'X', items: [{ text: 'A', ...item }, { text: 'B' }] })
    expect((await u.api.post('/checklists', corpo({ send_hour: 24 }))).status).toBe(400)
    expect((await u.api.post('/checklists', corpo({ weekly_goal: 8 }))).status).toBe(400)
    const { data } = await u.api.post('/checklists', corpo({ send_hour: 0, weekly_goal: 5 }))
    const copia = await u.api.post(`/checklists/${data.id}/duplicate`)
    expect(copia.data.items[0]).toMatchObject({ send_hour: 0, weekly_goal: 5 })
    expect(copia.data.items[1]).toMatchObject({ send_hour: null, weekly_goal: null })
  })
})
