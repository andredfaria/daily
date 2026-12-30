import { iniciarAmbiente, Ambiente, Usuario } from './ambiente'
import { formatDateSaoPaulo } from '../services/assetMath'
import { somarMeses } from '../services/datas'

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
/** Só o texto das mensagens que saíram para o usuário. */
const recebidas = (u: Usuario) => amb.waha.enviadas.filter((e) => e.chatId.startsWith(u.numero)).map((e) => e.texto ?? '')

describe('limite por categoria', () => {
  it('aparece no gasto anotado e avisa uma vez por nível', async () => {
    const { checkCategoryBudgets } = await import('../services/orcamentoCategoriaStore')
    expect((await ana.api.put('/planejamento/orcamentos/lazer', { amount: '200,00' })).status).toBe(200)
    expect((await ana.api.put('/planejamento/orcamentos/inexistente', { amount: 10 })).status).toBe(404)
    expect((await ana.api.put('/planejamento/orcamentos/lazer', { amount: 0 })).status).toBe(400)

    // Abaixo de 80%: nada sai.
    const r = await ana.api.post('/expenses', { amount: 100, description: 'show', category: 'lazer' })
    expect(r.data.orcamento).toMatchObject({ limite: 200, gasto: 100, pct: 50, restante: 100 })
    await checkCategoryBudgets(ana.id)
    expect(recebidas(ana)).toEqual([])

    await ana.api.post('/expenses', { amount: 70, description: 'bar', category: 'lazer' })
    await checkCategoryBudgets(ana.id)
    await checkCategoryBudgets(ana.id)
    expect(recebidas(ana)).toHaveLength(1)
    expect(recebidas(ana)[0]).toContain('(85%)')

    // Passa de 100% pelo /gasto: a resposta já avisa, o agendador não repete.
    const resposta = await amb.mandarMensagem(ana, '/gasto 50 cinema #lazer')
    expect(resposta).toMatch(/🔴 Lazer no mês: R\$.220,00 de R\$.200,00 \(110%\)/)
    await checkCategoryBudgets(ana.id)
    expect(recebidas(ana)).toHaveLength(2)

    expect((await ana.api.get(`/planejamento/orcamentos?mes=${mes}`)).data)
      .toEqual([{ category: 'lazer', limite: 200, gasto: 220, pct: 110, restante: -20 }])
    expect((await bia.api.get('/planejamento/orcamentos')).data).toEqual([])
  })

  it('some junto com a categoria apagada', async () => {
    const cats = (await ana.api.post('/expenses/categories', { name: 'Pets', icon: 'pets' })).data
    const { key } = cats.find((c: any) => c.nome === 'Pets')
    await ana.api.put(`/planejamento/orcamentos/${key}`, { amount: 50 })
    await ana.api.delete(`/expenses/categories/${key}`)
    expect((await ana.api.get('/planejamento/orcamentos')).data.map((o: any) => o.category)).toEqual(['lazer'])
  })
})

describe('saldo do mês', () => {
  it('receita mensal muda daqui para a frente sem reescrever o passado', async () => {
    const inicio = somarMeses(mes, -2)
    const nova = { name: 'Salário', amount: 5000, kind: 'monthly', received_on: `${inicio}-05` }
    expect((await bia.api.post('/planejamento/receitas', nova)).status).toBe(201)
    await bia.api.post('/expenses', { amount: 300, description: 'mercado', spent_on: hoje })
    await bia.api.post('/bills', { name: 'Internet', amount: 100, recurrence_type: 'monthly', recurrence_day_of_month: 28 })

    const saldo = async (m = mes) => (await bia.api.get(`/planejamento/saldo?mes=${m}`)).data
    expect(await saldo()).toMatchObject({ saldo: 4600, receitas: { total: 5000 }, contas: { aberto: 100, pago: 0 }, gastos: 300 })

    const [receita] = (await saldo()).receitas.itens
    const editada = { ...nova, amount: 6000, received_on: `${mes}-05` }
    expect((await bia.api.patch(`/planejamento/receitas/${receita.id}?mes=${mes}`, editada)).status).toBe(200)
    expect((await saldo()).receitas.total).toBe(6000)
    expect((await saldo(somarMeses(mes, -1))).receitas.total).toBe(5000)
    expect((await saldo()).historico.slice(-3).map((h: any) => h.receitas)).toEqual([5000, 5000, 6000])

    // Apagar vale do mês aberto em diante; a versão antiga continua no passado.
    const [atual] = (await saldo()).receitas.itens
    expect((await ana.api.delete(`/planejamento/receitas/${atual.id}?mes=${mes}`)).status).toBe(404)
    expect((await bia.api.delete(`/planejamento/receitas/${atual.id}?mes=${mes}`)).status).toBe(204)
    expect((await saldo()).receitas.total).toBe(0)
    expect((await saldo(somarMeses(mes, -1))).receitas.total).toBe(5000)
  })

  it('recusa mês e valor inválidos com frase', async () => {
    expect((await bia.api.get('/planejamento/saldo?mes=2026-13')).status).toBe(400)
    const r = await bia.api.post('/planejamento/receitas', { name: '', amount: 1, kind: 'once', received_on: hoje })
    expect([r.status, r.data.error]).toEqual([400, 'Nome: preencha este campo'])
  })
})

describe('metas de economia', () => {
  it('soma depósitos, aceita retirada até o que tem e não mistura usuários', async () => {
    expect((await ana.api.post('/planejamento/economias', { name: 'Viagem', target_amount: 1000 })).status).toBe(201)
    const [{ id }] = (await ana.api.get('/planejamento/economias')).data
    const depositar = (corpo: object, u = ana) => u.api.post(`/planejamento/economias/${id}/depositos`, { deposited_on: hoje, ...corpo })

    expect((await depositar({ amount: 300 })).status).toBe(201)
    expect((await depositar({ amount: 300.01, retirada: true })).status).toBe(400)
    expect((await depositar({ amount: 50, retirada: true })).status).toBe(201)
    expect((await depositar({ amount: 10 }, bia)).status).toBe(404)

    const [meta] = (await ana.api.get('/planejamento/economias')).data
    expect(meta).toMatchObject({ guardado: 250, pct: 25, falta: 750, concluida: false })
    expect((await ana.api.get('/planejamento/saldo')).data.guardado).toBe(250)
    expect((await bia.api.get('/planejamento/economias')).data).toEqual([])

    expect((await bia.api.delete(`/planejamento/economias/${id}`)).status).toBe(404)
    expect((await ana.api.delete(`/planejamento/economias/${id}`)).status).toBe(204)
    expect(await linhas('SELECT id FROM savings_deposits')).toEqual([])
  })
})

describe('assinaturas', () => {
  it('acha a cobrança repetida e deixa ignorar e voltar', async () => {
    for (const n of [-2, -1, 0]) {
      await ana.api.post('/expenses', { amount: 21.9, description: 'Spotify', spent_on: `${somarMeses(mes, n)}-01` })
    }
    const antes = (await ana.api.get('/planejamento/assinaturas')).data
    expect(antes.itens).toMatchObject([{ chave: 'spotify', periodicidade: 'mensal', totalAnual: 262.8 }])
    expect([antes.totalAnual, antes.totalMensal]).toEqual([262.8, 21.9])

    const fora = (await ana.api.put('/planejamento/assinaturas/ignorar', { chave: 'spotify', ignorar: true })).data
    expect([fora.itens.length, fora.ignoradas.length, fora.totalAnual]).toEqual([0, 1, 0])
    const volta = (await ana.api.put('/planejamento/assinaturas/ignorar', { chave: 'spotify', ignorar: false })).data
    expect(volta.itens).toHaveLength(1)
  })
})

describe('desfazer', () => {
  it('/desfazer apaga só o último gasto do WhatsApp', async () => {
    await amb.mandarMensagem(bia, '/gasto 10 café')
    await amb.mandarMensagem(bia, '/gasto 99 engano')
    expect(await amb.mandarMensagem(bia, '/desfazer')).toMatch(/Apaguei: \*engano\* — R\$.99,00/)
    expect(await amb.mandarMensagem(bia, '/desfazer')).toMatch(/^O último registro já foi desfeito/)
    const restantes = await linhas(`SELECT description FROM expenses WHERE user_id = ? AND source = 'whatsapp'`, [bia.id])
    expect(restantes).toEqual([{ description: 'café' }])
  })

  it('/desfazer reabre a conta com o valor de antes', async () => {
    const { data: conta } = await bia.api.post('/bills', {
      name: 'Luz', amount: 120, is_fixed: false, recurrence_type: 'monthly', recurrence_day_of_month: 10, category: 'casa',
    })
    expect(await amb.mandarMensagem(bia, '/paguei luz 187,40')).toMatch(/Luz paga/)
    expect(await amb.mandarMensagem(bia, '/desfazer')).toMatch(/Luz\* voltou para em aberto/)
    const [o] = await linhas(
      'SELECT amount, amount_is_actual, paid_at FROM bill_occurrences WHERE bill_id = ? ORDER BY due_date LIMIT 1', [conta.id])
    expect([Number(o.amount), o.amount_is_actual, o.paid_at]).toEqual([120, 0, null])
    expect(await linhas('SELECT id FROM bill_payments WHERE bill_id = ?', [conta.id])).toEqual([])
  })

  it('/desfazer desmarca o item do checklist', async () => {
    await amb.pool.query(`INSERT INTO checklists (id, user_id, name) VALUES ('c-desfazer', ?, 'Manhã')`, [bia.id])
    await amb.pool.query(
      `INSERT INTO checklist_daily_polls (user_id, checklist_id, poll_date, status, total_count, poll_items, selected_options)
       VALUES (?, 'c-desfazer', ?, 'sent', 2, '["Ler","Correr"]', '["Ler"]')`, [bia.id, hoje])
    expect(await amb.mandarMensagem(bia, '/marcar correr')).toMatch(/\(2\/2\)/)
    expect(await amb.mandarMensagem(bia, '/desfazer')).toBe('↩️ Desmarquei: *Correr* (1/2)')
    const [p] = await linhas(`SELECT selected_options, completed_count, status FROM checklist_daily_polls WHERE checklist_id = 'c-desfazer'`)
    expect(p).toEqual({ selected_options: ['Ler'], completed_count: 1, status: 'sent' })
  })

  it('exclusão pelo app volta igual, uma vez só', async () => {
    const [{ id }] = await linhas(`SELECT id FROM expenses WHERE user_id = ? AND source = 'whatsapp'`, [bia.id])
    const { data: apagado } = await bia.api.delete(`/expenses/${id}`)
    expect(await linhas('SELECT id FROM expenses WHERE id = ?', [id])).toEqual([])
    expect((await bia.api.post('/expenses/restaurar', apagado)).status).toBe(201)
    expect((await bia.api.post('/expenses/restaurar', apagado)).status).toBe(201)
    expect(await linhas('SELECT description, source, user_id FROM expenses WHERE id = ?', [id]))
      .toEqual([{ description: 'café', source: 'whatsapp', user_id: bia.id }])

    const link = await bia.api.post('/expenses/restaurar', { ...apagado, product_url: 'javascript:alert(1)' })
    expect(link.status).toBe(400)
  })
})

describe('variação do valor da conta', () => {
  it('avisa no app e no WhatsApp quando foge da média', async () => {
    const { data: conta } = await ana.api.post('/bills', {
      name: 'Água', amount: 100, is_fixed: false, recurrence_type: 'monthly', recurrence_day_of_month: 15, category: 'casa',
    })
    // A paga em um clique (n = -4) fica com a estimativa e não entra na média.
    for (const n of [-1, -2, -3, -4]) {
      const [real, valor, id] = [n === -4 ? 0 : 1, n === -4 ? 900 : 100, `agua${n}`]
      const venc = `${somarMeses(mes, n)}-15`
      await amb.pool.query(
        `INSERT INTO bill_occurrences (id, bill_id, due_date, amount, amount_is_actual, paid_at, paid_source) VALUES (?, ?, ?, ?, ?, NOW(), 'app')`,
        [id, conta.id, venc, valor, real])
      await amb.pool.query(
        `INSERT INTO bill_payments (user_id, bill_id, occurrence_id, bill_name, category, due_date, amount, paid_at, source)
         VALUES (?, ?, ?, 'Água', 'casa', ?, ?, NOW(), 'app')`, [ana.id, conta.id, id, venc, valor])
    }
    expect(await amb.mandarMensagem(ana, '/paguei água 150')).toMatch(/📈 50% acima da média dos últimos 3 pagamentos/)

    const [ocorrencia] = await linhas(`SELECT id FROM bill_occurrences WHERE bill_id = ? AND due_date >= ? ORDER BY due_date LIMIT 1`, [conta.id, `${mes}-01`])
    const editar = async (amount: number | null) => (await ana.api.patch(`/occurrences/${ocorrencia.id}`, { amount })).data.variacao
    expect(await editar(110)).toBeNull()
    expect(await editar(60)).toMatchObject({ pct: -40, media: 100 })

    const fechamento = (await ana.api.get(`/analytics/bills-month?mes=${mes}`)).data
    const item = fechamento.categorias.flatMap((c: any) => c.itens).find((i: any) => i.bill_name === 'Água')
    expect(item.variacao).toMatchObject({ pct: -40 })

    // Desligado em Configurações: ninguém avisa.
    expect((await ana.api.patch('/users/me', { bill_variation_alert_pct: null })).status).toBe(200)
    expect(await editar(300)).toBeNull()
    expect((await ana.api.patch('/users/me', { bill_variation_alert_pct: 2 })).status).toBe(400)
  })
})
