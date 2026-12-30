import { iniciarAmbiente, Ambiente, Usuario } from './ambiente'

let amb: Ambiente
let ana: Usuario
let bia: Usuario

const dia = (n: number): string => new Date(Date.now() - 3 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10)
const ano = Number(dia(0).slice(0, 4))

beforeAll(async () => {
  amb = await iniciarAmbiente()
  amb.waha.cotacoes.set('PETR4', 40).set('MXRF11', 10).set('VALE3', 60)
  ana = await amb.criarUsuario()
  bia = await amb.criarUsuario()
})
afterAll(async () => { await amb.encerrar() })

async function novoAtivo(u: Usuario, corpo: Record<string, unknown>): Promise<string> {
  const r = await u.api.post('/assets', corpo)
  expect(r.status).toBe(201)
  return r.data.id
}
const ativo = async (u: Usuario, id: string) => (await u.api.get('/assets')).data.find((a: any) => a.id === id)

describe('operações', () => {
  it('compra, venda, correção e exclusão refazem quantidade e preço médio', async () => {
    const id = await novoAtivo(ana, { ticker: 'PETR4', kind: 'stock', quantity: 100, avg_price: 30, since: dia(-30) })
    const op = (corpo: Record<string, unknown>) => ana.api.post('/investimentos/operacoes', { ativo: id, custos: 0, ...corpo })

    expect((await op({ tipo: 'compra', data: dia(-20), quantidade: 100, preco: 40 })).data.posicao).toEqual({ quantidade: 200, preco_medio: 35 })
    const venda = await op({ tipo: 'venda', data: dia(-10), quantidade: 50, preco: 45, custos: 5 })
    expect(venda.status).toBe(201)
    expect(venda.data.operacoes[0]).toMatchObject({ tipo: 'venda', resultado: 495, day_trade: false })
    expect(await ativo(ana, id)).toMatchObject({ quantity: 150, avg_price: 35, realized: 495, dividends: 0 })

    // Vender mais do que havia no dia, com a data errada ou não.
    const demais = await op({ tipo: 'venda', data: dia(-25), quantidade: 101, preco: 45 })
    expect(demais.status).toBe(422)
    expect(demais.data.error).toMatch(/só 100 PETR4/)
    // Apagar a compra que cobre a venda também não pode deixar saldo negativo.
    const compra = venda.data.operacoes.find((o: any) => o.tipo === 'compra')
    expect((await op({ tipo: 'venda', data: dia(-5), quantidade: 60, preco: 41 })).status).toBe(201)
    expect((await ana.api.delete(`/investimentos/operacoes/${compra.id}`)).status).toBe(422)
    expect(await ativo(ana, id)).toMatchObject({ quantity: 90 })

    // Corrigir a compra muda o preço médio de tudo o que veio depois.
    expect((await ana.api.put(`/investimentos/operacoes/${compra.id}`, { tipo: 'compra', data: dia(-20), quantidade: 100, preco: 50 })).status).toBe(204)
    expect(await ativo(ana, id)).toMatchObject({ quantity: 90, avg_price: 40 })

    expect((await op({ tipo: 'venda', data: dia(1), quantidade: 1, preco: 1 })).status).toBe(400)
    expect((await op({ tipo: 'compra', data: dia(0), quantidade: 0, preco: 1 })).status).toBe(400)
  })

  it('editar a posição no cadastro corrige no lugar ou entra como posição nova', async () => {
    const id = await novoAtivo(ana, { ticker: 'VALE3', quantity: 10, avg_price: 50, since: dia(-9) })
    const historico = async () => (await ana.api.get('/investimentos/operacoes', { params: { ativo: id } })).data.operacoes
    await ana.api.patch(`/assets/${id}`, { quantity: 12, avg_price: 50 })
    expect(await historico()).toMatchObject([{ tipo: 'posicao', data: dia(-9), quantidade: 12 }])

    await ana.api.post('/investimentos/operacoes', { ativo: id, tipo: 'compra', data: dia(-3), quantidade: 8, preco: 60 })
    await ana.api.patch(`/assets/${id}`, { quantity: 30, avg_price: 55 })
    expect((await historico()).map((o: any) => [o.tipo, o.data, o.quantidade])).toEqual([
      ['posicao', dia(0), 30], ['compra', dia(-3), 8], ['posicao', dia(-9), 12],
    ])
    expect(await ativo(ana, id)).toMatchObject({ quantity: 30, avg_price: 55 })
    // Mudar só o alvo não mexe no histórico.
    await ana.api.patch(`/assets/${id}`, { quantity: 30, avg_price: 55, target_price: 90 })
    expect(await historico()).toHaveLength(3)
  })

  it('ninguém lê nem muda operação de outra pessoa', async () => {
    const id = (await ana.api.get('/assets')).data[0].id
    const op = (await ana.api.get('/investimentos/operacoes', { params: { ativo: id } })).data.operacoes[0]
    expect((await bia.api.get('/investimentos/operacoes', { params: { ativo: id } })).status).toBe(404)
    expect((await bia.api.post('/investimentos/operacoes', { ativo: id, tipo: 'compra', data: dia(0), quantidade: 1, preco: 1 })).status).toBe(404)
    expect((await bia.api.put(`/investimentos/operacoes/${op.id}`, { tipo: op.tipo, data: dia(0), quantidade: 1, preco: 1 })).status).toBe(404)
    expect((await bia.api.delete(`/investimentos/operacoes/${op.id}`)).status).toBe(404)
    expect((await bia.api.delete(`/assets/${id}`)).status).toBe(404)
  })
})

describe('proventos e retorno total', () => {
  it('somam no retorno do ativo e no resumo do ano', async () => {
    const u = await amb.criarUsuario()
    const id = await novoAtivo(u, { ticker: 'MXRF11', kind: 'fii', quantity: 100, avg_price: 10, since: dia(-60) })
    const novo = (valor: number, data: string) => u.api.post('/investimentos/proventos', { ativo: id, tipo: 'rendimento', data, valor })
    expect((await novo(9.5, dia(0))).status).toBe(201)
    expect((await novo(10.5, dia(0))).status).toBe(201)
    expect((await novo(1, dia(1))).status).toBe(400)

    expect(await ativo(u, id)).toMatchObject({ dividends: 20, total_return: 20, total_return_pct: 2 })
    const lista = (await u.api.get('/investimentos/proventos')).data
    expect(lista).toMatchObject({ ano, total: 20, ultimos_12_meses: 20, anos: [ano] })
    expect(lista.por_mes).toHaveLength(12)

    const { id: provento } = lista.itens[0]
    expect((await bia.api.put(`/investimentos/proventos/${provento}`, { tipo: 'rendimento', data: dia(0), valor: 1 })).status).toBe(404)
    expect((await bia.api.delete(`/investimentos/proventos/${provento}`)).status).toBe(404)
    expect((await u.api.put(`/investimentos/proventos/${provento}`, { ativo: id, tipo: 'rendimento', data: dia(0), valor: 5 })).status).toBe(200)
    expect((await u.api.delete(`/investimentos/proventos/${provento}`)).status).toBe(204)
    expect((await u.api.get('/investimentos/proventos')).data.itens).toHaveLength(1)
  })

  it('remover o ativo guarda vendas e proventos para o IR, a menos que se peça para apagar', async () => {
    const u = await amb.criarUsuario()
    for (const historico of [undefined, 'apagar']) {
      const id = await novoAtivo(u, { ticker: 'PETR4', quantity: 1000, avg_price: 20, since: dia(-2) })
      await u.api.post('/investimentos/operacoes', { ativo: id, tipo: 'venda', data: dia(-1), quantidade: 1000, preco: 25 })
      await u.api.post('/investimentos/proventos', { ativo: id, tipo: 'jcp', data: dia(-1), valor: 100 })
      expect((await u.api.delete(`/assets/${id}`, { params: { historico } })).status).toBe(204)

      const anoVenda = Number(dia(-1).slice(0, 4))
      const ir = (await u.api.get('/investimentos/ir', { params: { ano: anoVenda } })).data
      // A segunda volta apaga o próprio histórico, não o que ficou da primeira.
      expect(ir.proventos).toEqual([{ ticker: 'PETR4', tipo: 'jcp', total: 100 }])
      expect(ir.meses).toMatchObject([{ grupo: 'acoes', vendido: 25000, resultado: 5000, isento: false, imposto: 750 }])
      if (ano === anoVenda) expect(ir.bens).toEqual([])
    }
    const csv = await u.api.get('/investimentos/ir/csv', { params: { ano: Number(dia(-1).slice(0, 4)) } })
    expect(csv.headers['content-type']).toContain('text/csv')
    expect(csv.data).toContain('PETR4;JCP;100')
    expect((await u.api.get('/investimentos/ir', { params: { ano: ano + 1 } })).status).toBe(400)
  })
})

describe('renda fixa', () => {
  const cdb = (corpo: Record<string, unknown> = {}) => ({
    nome: 'CDB Banco X', tipo: 'cdb', indexador: 'cdi', taxa: 100, valor: 1000, inicio: dia(-40), vencimento: null, isento: false, ...corpo,
  })

  it('sem taxas guardadas e com o Banco Central fora, mostra o aplicado e avisa', async () => {
    const u = await amb.criarUsuario()
    const r = await u.api.post('/investimentos/renda-fixa', cdb())
    expect(r.status).toBe(201)
    expect(r.data).toMatchObject({ sem_indice: 1, total: { aplicado: 1000, bruto: 1000 }, titulos: [{ hoje: null }] })
    // Prefixado não depende do índice.
    const pre = await u.api.post('/investimentos/renda-fixa', cdb({ nome: 'Pré', indexador: 'pre', taxa: 12 }))
    expect(pre.data.sem_indice).toBe(1)
    expect(pre.data.titulos.find((t: any) => t.nome === 'Pré').hoje.bruto).toBeGreaterThan(1000)
  })

  it('rende pelo CDI, resgata parte, resgata tudo e desfaz', async () => {
    // 0,1% por dia corrido nos últimos 60 dias, para a conta ficar fácil de conferir.
    await amb.pool.query('INSERT INTO index_rates (series, ref_date, pct) VALUES ?', [
      Array.from({ length: 60 }, (_, i) => ['cdi', dia(-60 + i), 0.1]),
    ])
    const u = await amb.criarUsuario()
    const r = await u.api.post('/investimentos/renda-fixa', cdb())
    const [t] = r.data.titulos
    const bruto = Math.round(1000 * Math.pow(1.001, 40) * 100) / 100
    expect(t.hoje.bruto).toBe(bruto)
    expect(t.hoje.aliquota).toBe(22.5)
    expect(t.hoje.liquido).toBeCloseTo(1000 + (bruto - 1000) * 0.775, 1)

    const rota = `/investimentos/renda-fixa/${t.id}`
    expect((await u.api.post(`${rota}/resgate`, { data: dia(0), valor: 5000, tudo: false })).status).toBe(400)
    expect((await u.api.post(`${rota}/resgate`, { data: dia(-41), valor: 10, tudo: true })).status).toBe(400)
    expect((await bia.api.post(`${rota}/resgate`, { data: dia(0), valor: 10, tudo: true })).status).toBe(404)

    const metade = await u.api.post(`${rota}/resgate`, { data: dia(0), valor: bruto / 2, tudo: false })
    expect(metade.data.titulos).toMatchObject([{ valor: 500, encerrado_em: null }, { valor: 500, encerrado_em: dia(0) }])
    expect(metade.data.total.aplicado).toBe(500)

    const tudo = await u.api.post(`${rota}/resgate`, { data: dia(0), valor: 530, tudo: true })
    expect(tudo.data.total.aplicado).toBe(0)
    expect((await u.api.post(`${rota}/resgate`, { data: dia(0), valor: 530, tudo: true })).status).toBe(409)
    const refeito = await u.api.delete(`${rota}/resgate`)
    expect(refeito.data.total.aplicado).toBe(500)

    const ir = (await u.api.get('/investimentos/ir')).data
    expect(ir.rendaFixa.reduce((s: number, x: any) => s + x.resgatado, 0)).toBeCloseTo(bruto / 2, 2)
  })

  it('entra no patrimônio da análise e no /carteira', async () => {
    const u = await amb.criarUsuario()
    await u.api.post('/investimentos/renda-fixa', cdb())
    const { pontos } = (await u.api.get('/assets/history', { params: { days: 10 } })).data
    expect(pontos).toHaveLength(11)
    expect(pontos[10].current_value).toBeGreaterThan(pontos[0].current_value)
    expect(pontos[0].invested_value).toBe(1000)
    expect(await amb.mandarMensagem(u, '/carteira')).toMatch(/\*Patrimônio:\* R\$ 1\.04/)
  })
})

describe('alocação-alvo', () => {
  it('soma 100% ou fica sem meta', async () => {
    const put = (corpo: Record<string, number>) => ana.api.put('/investimentos/alocacao', corpo)
    expect((await put({ stock: 50, fii: 20, crypto: 10, renda_fixa: 10 })).status).toBe(400)
    expect((await put({ stock: 50, fii: 20, crypto: 0, renda_fixa: 30 })).data).toEqual({ stock: 50, fii: 20, crypto: 0, renda_fixa: 30 })
    expect((await bia.api.get('/investimentos/alocacao')).data).toEqual({ stock: 0, fii: 0, crypto: 0, renda_fixa: 0 })
    expect((await put({ stock: 0, fii: 0, crypto: 0, renda_fixa: 0 })).status).toBe(200)
  })
})

describe('migration 049', () => {
  it('quem já tinha ativos ganha uma posição inicial, uma vez só', async () => {
    const u = await amb.criarUsuario()
    await amb.pool.query(
      `INSERT INTO assets (user_id, ticker, kind, quantity, avg_price, created_at)
       VALUES (?, 'ITUB4', 'stock', 7, 30.5, '2026-03-10 01:30:00'), (?, 'BBAS3', 'stock', 0, 0, '2026-03-10 12:00:00')`,
      [u.id, u.id],
    )
    const { runMigrations } = await import('../migrate')
    for (let i = 0; i < 2; i++) {
      await amb.pool.query(`DELETE FROM migration_log WHERE name = '049_investimentos'`)
      await runMigrations()
    }
    const [rows]: any = await amb.pool.query(
      `SELECT ticker, kind, DATE_FORMAT(traded_on, '%Y-%m-%d') AS dia, quantity, price FROM asset_operations WHERE user_id = ?`, [u.id])
    // 01:30 em UTC ainda é o dia 9 em São Paulo.
    expect(rows).toEqual([{ ticker: 'ITUB4', kind: 'posicao', dia: '2026-03-09', quantity: '7.00000000', price: '30.50000000' }])
  })
})
