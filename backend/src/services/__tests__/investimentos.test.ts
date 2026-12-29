import { Operacao, TipoOperacao, apurar, resultadoPorOperacao } from '../operacoes'
import { aliquotaIof, aliquotaIr, calcularResgate, diasUteis, Series, Titulo, valorBruto } from '../rendaFixa'
import { RelatorioIr, apurarMeses, csvDoRelatorio } from '../relatorioIr'
import { somarDias, diaDaSemana } from '../datas'

let ordem = 0
const op = (tipo: TipoOperacao, data: string, quantidade: number, preco: number, custos = 0): Operacao =>
  ({ id: `${tipo}-${++ordem}`, ordem, tipo, data, quantidade, preco, custos })

describe('razão das operações', () => {
  it('compra recalcula o preço médio com as taxas', () => {
    const a = apurar([op('compra', '2026-01-05', 100, 10, 5), op('compra', '2026-02-05', 100, 20)])
    expect(a.posicao.quantidade).toBe(200)
    expect(a.posicao.precoMedio).toBeCloseTo((1005 + 2000) / 200, 8)
    expect(a.aplicado).toBe(3005)
  })

  it('venda apura o lucro contra o preço médio, desconta taxas e não muda o preço médio', () => {
    const a = apurar([op('compra', '2026-01-05', 100, 10), op('venda', '2026-03-10', 40, 15, 4)])
    expect(a.posicao).toEqual({ quantidade: 60, precoMedio: 10 })
    expect(a.vendas).toMatchObject([{ quantidade: 40, vendido: 600, resultado: 196, dayTrade: false }])
  })

  it('posição informada recomeça a conta e vale a partir do dia dela', () => {
    const ops = [op('compra', '2026-01-05', 100, 10), op('posicao', '2026-02-01', 50, 30), op('compra', '2026-03-01', 50, 40)]
    expect(apurar(ops).posicao).toEqual({ quantidade: 100, precoMedio: 35 })
    // Compra retroativa, anterior à posição informada, não muda o que se tem hoje.
    expect(apurar([...ops, op('compra', '2025-12-01', 10, 1)]).posicao).toEqual({ quantidade: 100, precoMedio: 35 })
    // A posição num dia do passado.
    expect(apurar(ops, { ate: '2026-01-31' }).posicao).toEqual({ quantidade: 100, precoMedio: 10 })
  })

  it('no mesmo dia a compra vale antes da venda, mesmo anotada depois', () => {
    const a = apurar([op('venda', '2026-01-05', 10, 12), op('compra', '2026-01-05', 10, 10)])
    expect(a.semSaldo).toBeNull()
    expect(a.vendas[0].resultado).toBe(20)
  })

  it('day trade casa compra e venda do dia e não mexe no preço médio da posição', () => {
    const a = apurar([
      op('compra', '2026-01-05', 100, 10),
      op('compra', '2026-02-10', 50, 20),
      op('venda', '2026-02-10', 80, 22),
    ], { dayTrade: true })
    expect(a.vendas).toMatchObject([
      { quantidade: 50, resultado: 100, dayTrade: true },
      { quantidade: 30, resultado: 360, dayTrade: false },
    ])
    expect(a.posicao).toEqual({ quantidade: 70, precoMedio: 10 })
    expect([...resultadoPorOperacao(a.vendas).values()]).toEqual([{ resultado: 460, dayTrade: true }])
  })

  it('aponta venda maior que o saldo do dia', () => {
    const a = apurar([op('compra', '2026-01-05', 10, 10), op('venda', '2026-01-06', 15, 10), op('compra', '2026-01-07', 10, 10)])
    expect(a.semSaldo).toEqual({ data: '2026-01-06', disponivel: 10 })
  })

  it('zerar a posição não deixa sobra de ponto flutuante', () => {
    const a = apurar([op('compra', '2026-01-01', 0.1, 300000), op('compra', '2026-01-02', 0.2, 310000), op('venda', '2026-01-03', 0.3, 320000)])
    expect(a.posicao).toEqual({ quantidade: 0, precoMedio: 0 })
  })
})

// CDI fictício de 0,05% ao dia útil em 2026, com 1º de janeiro como feriado.
const cdi: Series['cdi'] = []
for (let d = '2026-01-02'; d <= '2026-12-31'; d = somarDias(d, 1)) {
  if (diaDaSemana(d) >= 1 && diaDaSemana(d) <= 5) cdi.push({ date: d, pct: 0.05 })
}
const ipca = Array.from({ length: 11 }, (_, i) => ({ date: `2026-${String(i + 1).padStart(2, '0')}-01`, pct: 0.5 }))
const series: Series = { cdi, selic: cdi, ipca }
const titulo = (t: Partial<Titulo>): Titulo =>
  ({ principal: 1000, indexador: 'cdi', taxa: 100, inicio: '2026-01-02', vencimento: null, isento: false, ...t })

describe('renda fixa', () => {
  it('CDI rende por dia útil, na proporção contratada', () => {
    // De sexta 02/01 a sexta 09/01: cinco taxas (02, 05, 06, 07 e 08).
    expect(valorBruto(titulo({}), '2026-01-09', series)).toBe(Math.round(1000 * Math.pow(1.0005, 5) * 100) / 100)
    expect(valorBruto(titulo({ taxa: 110 }), '2026-01-09', series)).toBe(Math.round(1000 * Math.pow(1.00055, 5) * 100) / 100)
  })

  it('prefixado usa 252 dias úteis por ano', () => {
    expect(valorBruto(titulo({ indexador: 'pre', taxa: 12 }), '2026-07-01', series))
      .toBeCloseTo(1000 * Math.pow(1.12, diasUteis('2026-01-02', '2026-07-01', cdi) / 252), 2)
  })

  it('IPCA+ corrige pelo índice e repete o último mês publicado', () => {
    const semJuros = titulo({ indexador: 'ipca', taxa: 0, inicio: '2026-01-01' })
    expect(valorBruto(semJuros, '2026-07-01', series)).toBeCloseTo(1000 * Math.pow(1.005, 6), 2)
    expect(valorBruto(semJuros, '2027-01-01', series)).toBeCloseTo(1000 * Math.pow(1.005, 12), 2)
  })

  it('para de render no vencimento e não rende antes do início', () => {
    const t = titulo({ vencimento: '2026-02-02' })
    expect(valorBruto(t, '2026-12-01', series)).toBe(valorBruto(t, '2026-02-02', series))
    expect(valorBruto(t, '2026-01-02', series)).toBe(1000)
  })

  it('sem a série do índice, não inventa valor', () => {
    const vazia: Series = { cdi: null, selic: null, ipca: null }
    expect(valorBruto(titulo({}), '2026-06-01', vazia)).toBeNull()
    expect(valorBruto(titulo({ indexador: 'pre', taxa: 10 }), '2026-06-01', vazia)).toBeGreaterThan(1000)
  })

  it('depois do fim da série, conta os dias de semana', () => {
    expect(diasUteis('2026-12-28', '2027-01-06', cdi)).toBe(4 + 3)
  })

  it('tabela regressiva e IOF', () => {
    expect([180, 181, 360, 361, 720, 721].map(aliquotaIr)).toEqual([22.5, 20, 20, 17.5, 17.5, 15])
    expect([0, 1, 29, 30].map(aliquotaIof)).toEqual([0, 96, 3, 0])
  })

  it('resgate desconta IOF e depois IR; isento não desconta nada', () => {
    expect(calcularResgate(1000, 1100, '2026-01-01', '2026-12-27', false))
      .toEqual({ bruto: 1100, rendimento: 100, aliquota: 20, iof: 0, ir: 20, liquido: 1080 })
    expect(calcularResgate(1000, 1010, '2026-01-01', '2026-01-11', false)).toMatchObject({ iof: 6.6, ir: 0.77, liquido: 1002.63 })
    expect(calcularResgate(1000, 1100, '2026-01-01', '2026-12-27', true)).toMatchObject({ aliquota: 0, ir: 0, liquido: 1100 })
    expect(calcularResgate(1000, 990, '2026-01-01', '2026-12-27', false)).toMatchObject({ rendimento: -10, ir: 0, liquido: 990 })
  })
})

const venda = (data: string, vendido: number, resultado: number, dayTrade = false) =>
  ({ operacaoId: 'x', data, quantidade: 1, vendido, resultado, dayTrade })

describe('apuração mensal do IR', () => {
  it('ações: isento até R$ 20 mil no mês, 15% acima, prejuízo compensa', () => {
    const meses = apurarMeses([
      { kind: 'stock', venda: venda('2026-01-10', 12000, 500) },
      { kind: 'stock', venda: venda('2026-01-20', 8000, 300) },
      { kind: 'stock', venda: venda('2026-02-10', 5000, -1000) },
      { kind: 'stock', venda: venda('2026-03-10', 30000, 3000) },
      { kind: 'stock', venda: venda('2026-04-10', 20000.01, 100) },
    ])
    expect(meses.map((m) => [m.mes, m.isento, m.compensado, m.base, m.imposto, m.prejuizoAcumulado])).toEqual([
      ['2026-01', true, 0, 0, 0, 0],
      ['2026-02', false, 0, 0, 0, 1000],
      ['2026-03', false, 1000, 2000, 300, 0],
      ['2026-04', false, 0, 100, 15, 0],
    ])
  })

  it('day trade e FII pagam 20% sem isenção, cada um com o próprio prejuízo', () => {
    const meses = apurarMeses([
      { kind: 'stock', venda: venda('2026-01-10', 1000, -200, true) },
      { kind: 'fii', venda: venda('2026-01-11', 1000, 100) },
      { kind: 'stock', venda: venda('2026-02-10', 1000, 300, true) },
    ])
    expect(meses.map((m) => [m.mes, m.grupo, m.imposto])).toEqual([
      ['2026-01', 'day_trade', 0], ['2026-01', 'fii', 20], ['2026-02', 'day_trade', 20],
    ])
  })

  it('cripto: isento até R$ 35 mil; acima, perda de uma venda não abate a outra', () => {
    const meses = apurarMeses([
      { kind: 'crypto', venda: venda('2026-01-10', 35000, 5000) },
      { kind: 'crypto', venda: venda('2026-02-10', 30000, 2000) },
      { kind: 'crypto', venda: venda('2026-02-11', 10000, -500) },
    ])
    expect(meses.map((m) => [m.isento, m.base, m.imposto])).toEqual([[true, 0, 0], [false, 2000, 300]])
  })

  it('CSV com vírgula decimal, seções e texto protegido', () => {
    const r: RelatorioIr = {
      ano: 2026, ate: '2026-12-31',
      bens: [{ ticker: 'PETR4', kind: 'stock', quantidadeAnterior: 0, custoAnterior: 0, quantidade: 100, custo: 3050.5 }],
      proventos: [{ ticker: 'PETR4', tipo: 'jcp', total: 82.5 }],
      meses: apurarMeses([{ kind: 'stock', venda: venda('2026-03-10', 30000, 3000) }]),
      rendaFixa: [{ nome: '=CDB; "bom"', aplicado: 1000, saldoAnterior: null, saldo: 1100, resgatado: 0, rendimento: 0, imposto: 0 }],
    }
    const csv = csvDoRelatorio(r)
    expect(csv.startsWith('\uFEFFRelatório')).toBe(true)
    expect(csv).toContain('PETR4;Ação;0;0;100;3050,5')
    expect(csv).toContain('PETR4;JCP;82,5')
    expect(csv).toContain('03/2026;Ações;30000;3000;Não;0;3000;450;0')
    expect(csv).toContain(`"'=CDB; ""bom""";1000;;1100;0;0;0`)
  })
})
