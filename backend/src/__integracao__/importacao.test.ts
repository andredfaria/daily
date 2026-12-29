import { formatDateSaoPaulo } from '../services/assetMath'
import { somarDias } from '../services/datas'
import { iniciarAmbiente, type Ambiente, type Usuario } from './ambiente'

let amb: Ambiente
let ana: Usuario
let bia: Usuario
const hoje = formatDateSaoPaulo(new Date())
const br = (d: string) => d.split('-').reverse().join('/')

beforeAll(async () => {
  amb = await iniciarAmbiente()
  ana = await amb.criarUsuario()
  bia = await amb.criarUsuario()
}, 60_000)
afterAll(() => amb.encerrar())

const extrato = [
  'Data;Descrição;Valor',
  `${br(somarDias(hoje, -1))};SUPERMERCADO BOM;-120,50`,
  `${br(somarDias(hoje, -2))};PIX ENVIADO - CLUBE DO BAIRRO;-60,00`,
  `${br(somarDias(hoje, -3))};PADARIA;-15,00`,
  `${br(somarDias(hoje, -3))};PAGAMENTO CONTA;-99,90`,
  `${br(somarDias(hoje, -4))};PIX RECEBIDO - JOAO;200,00`,
].join('\r\n')

const previa = async (u: Usuario, conteudo = extrato) => {
  const r = await u.api.post('/expenses/importar/previa', { conteudo })
  expect(r.status).toBe(200)
  return r.data
}

const corpo = (linhas: any[]) => ({
  gastos: linhas.filter((l) => l.tipo === 'gasto').map(({ ref, data, descricao, valor, categoria }) => ({ ref, data, descricao, valor, categoria })),
  receitas: linhas.filter((l) => l.tipo === 'receita').map(({ ref, data, descricao, valor }) => ({ ref, data, descricao, valor })),
})

describe('importação de extrato', () => {
  it('a prévia cruza com o que já existe e não grava nada', async () => {
    await ana.api.post('/expenses', { amount: 15, description: 'pão', spent_on: somarDias(hoje, -3) })
    await ana.api.post('/expenses', { amount: 80, description: 'Pix para Clube do Bairro', category: 'lazer', spent_on: somarDias(hoje, -40) })
    await ana.api.post('/bills', { name: 'Internet', amount: 99.9, recurrence_type: 'once', due_date: hoje })

    const p = await previa(ana)
    expect(p).toMatchObject({ formato: 'csv', positivoEhGasto: false, de: somarDias(hoje, -4), ate: somarDias(hoje, -1), jaImportadas: 0, ignoradas: 0 })
    expect(p.linhas.map((l: any) => [l.descricao, l.categoria, l.marcada])).toEqual([
      ['Supermercado Bom', 'alimentação', true],
      ['Pix para Clube do Bairro', 'lazer', true], // aprendida do gasto antigo
      ['Padaria', 'alimentação', false],
      ['Pagamento Conta', 'outro', false],
      ['Pix de Joao', null, false],
    ])
    expect(p.linhas[2].aviso).toMatch(/^Já anotado: pão em /)
    expect(p.linhas[3].aviso).toMatch(/^Parece a conta Internet/)
    expect((await ana.api.get('/expenses/importar/recentes')).data).toEqual([])
  })

  it('grava o escolhido, não repete e desfaz o lote', async () => {
    const p = await previa(ana)
    const escolhidas = p.linhas.filter((l: any) => l.marcada || l.tipo === 'receita')
    const r = await ana.api.post('/expenses/importar', corpo(escolhidas))
    expect(r.status).toBe(201)
    expect(r.data).toMatchObject({ gastos: 2, receitas: 1 })

    // De novo: nada entra, e a prévia diz que já foi.
    expect((await ana.api.post('/expenses/importar', corpo(escolhidas))).data).toMatchObject({ gastos: 0, receitas: 0 })
    const segunda = await previa(ana)
    expect(segunda.jaImportadas).toBe(3)
    expect(segunda.linhas).toHaveLength(2)

    const { data: mes } = await ana.api.get('/expenses', { params: { from: somarDias(hoje, -4), to: hoje } })
    expect(mes.gastos.filter((g: any) => g.source === 'importacao').map((g: any) => g.amount)).toEqual([120.5, 60])

    const { data: recentes } = await ana.api.get('/expenses/importar/recentes')
    expect(recentes).toEqual([expect.objectContaining({ lote: r.data.lote, gastos: 2, receitas: 1, total: 180.5 })])
    // Só quem importou desfaz.
    expect((await bia.api.delete(`/expenses/importar/${r.data.lote}`)).status).toBe(404)
    expect((await ana.api.delete(`/expenses/importar/${r.data.lote}`)).data).toEqual({ apagados: 3 })
    expect((await previa(ana)).jaImportadas).toBe(0)
  })

  it('gasto importado que foi excluído volta com a identidade do extrato', async () => {
    const p = await previa(bia, `Data;Descrição;Valor\n${br(hoje)};CINEMA;-30,00\n`)
    await bia.api.post('/expenses/importar', corpo(p.linhas))
    const { data: { gastos: [g] } } = await bia.api.get('/expenses')
    const { data: apagado } = await bia.api.delete(`/expenses/${g.id}`)
    expect((await bia.api.post('/expenses/restaurar', apagado)).status).toBe(201)
    expect((await previa(bia, `Data;Descrição;Valor\n${br(hoje)};CINEMA;-30,00\n`)).jaImportadas).toBe(1)
  })

  it('aceita arquivo maior que o teto das outras rotas e explica o que não é extrato', async () => {
    const linhas = Array.from({ length: 1900 }, (_, i) => `${br(somarDias(hoje, -(i % 60)))};COMPRA NUMERO ${i} ${'X'.repeat(60)};-1${i % 90},00`)
    const grande = ['Data;Descrição;Valor', ...linhas].join('\n')
    expect(grande.length).toBeGreaterThan(100 * 1024)
    expect((await previa(bia, grande)).linhas).toHaveLength(1900)

    const ruim = await bia.api.post('/expenses/importar/previa', { conteudo: 'isto não é um extrato' })
    expect(ruim.status).toBe(422)
    expect(ruim.data.error).toMatch(/colunas de data e valor/)
    expect((await bia.api.post('/expenses/importar', { gastos: [], receitas: [] })).status).toBe(400)
    expect((await bia.api.post('/expenses/importar', { gastos: [{ ref: 'x' }] })).status).toBe(400)
  })
})
