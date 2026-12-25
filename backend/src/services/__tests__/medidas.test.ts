import { Medida, blocoMedidasSemana, lerRegistro, linhaMedida, serieDiaria, validarMedida } from '../medidas'
import { linhaDaCategoria, nivelDoAviso } from '../limiteCategoria'

const agua: Medida = { id: 'a', nome: 'Água', unidade: 'ml', modo: 'sum', meta: 2000 }
const peso: Medida = { id: 'p', nome: 'Peso', unidade: 'kg', modo: 'last', meta: null }

describe('lerRegistro', () => {
  it.each([
    ['peso 82,4', 'peso', 82.4],
    ['82,4 peso', 'peso', 82.4],
    ['água 500', 'água', 500],
    ['água 500 ml', 'água', 500],
    ['500ml água', 'água', 500],
    ['sono 7h30', 'sono', 7.5],
    ['sono 8h', 'sono', 8],
    ['passos 10.500', 'passos', 10500],
    ['copo de suco 2', 'copo de suco', 2],
  ])('%s', (t, termo, valor) => expect(lerRegistro(t, [agua, peso])).toEqual({ termo, valor }))
  it('sem nome, sem número ou com unidade desconhecida não registra', () => {
    for (const t of ['', '500', '500 ml', 'peso', 'peso 82x', 'peso 0']) expect(lerRegistro(t, [agua, peso])).toBeNull()
  })
})

describe('série e textos', () => {
  const r = [{ dia: '2026-12-24', valor: 300 }, { dia: '2026-12-25', valor: 500 }, { dia: '2026-12-25', valor: 1000 }]
  it('soma no dia ou fica com a última leitura', () => {
    expect(serieDiaria(r, 'sum')).toEqual([{ dia: '2026-12-24', valor: 300 }, { dia: '2026-12-25', valor: 1500 }])
    expect(serieDiaria(r, 'last')[1].valor).toBe(1000)
  })
  it('linha', () => {
    expect(linhaMedida(agua, serieDiaria(r, 'sum'), '2026-12-25')).toBe('*Água:* 1.500 de 2.000 ml hoje')
    expect(linhaMedida(agua, [{ dia: '2026-12-24', valor: 300 }], '2026-12-25')).toBe('*Água:* 0 de 2.000 ml hoje')
    expect(linhaMedida(peso, [{ dia: '2026-12-18', valor: 83 }, { dia: '2026-12-25', valor: 82.4 }], '2026-12-25'))
      .toBe('*Peso:* 82,4 kg (−0,6 desde 18/12)')
  })
  it('bloco da semana some sem registro', () => {
    expect(blocoMedidasSemana([{ medida: agua, serie: [] }])).toBeNull()
    expect(blocoMedidasSemana([{ medida: agua, serie: [{ dia: 'x', valor: 1000 }, { dia: 'y', valor: 2000 }] }]))
      .toContain('média de 1.500 ml por dia (2 dias, meta batida em 1)')
  })
  it('validação', () => {
    expect(validarMedida({ name: ' Café ', unit: 'xíc', mode: 'sum' })).toEqual({ nome: 'Café', unidade: 'xíc', modo: 'sum', meta: null })
    for (const ruim of [{ name: '' }, { mode: 'x' }, { goal: -1 }, { goal: '5' }]) {
      expect(validarMedida({ name: 'a', unit: '', mode: 'sum', ...ruim })).toHaveProperty('erro')
    }
  })
})

describe('limite por categoria', () => {
  it('níveis e texto', () => {
    expect([79, 80, 100, 100.01].map((total) => nivelDoAviso({ total, limite: 100 }))).toEqual([null, 'perto', 'perto', 'estourou'])
    expect(linhaDaCategoria({ key: 'x', nome: 'Alimentação', total: 640, limite: 800 })).toBe('Alimentação: R$ 640,00 de R$ 800,00 (80%)')
  })
})
