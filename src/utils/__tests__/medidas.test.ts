import { describe, expect, it } from 'vitest'
import { pontosDaMedida, situacaoMedida, type Medida } from '../medidas'

const base: Medida = { id: '1', name: 'Água', unit: 'ml', mode: 'sum', goal: 2000, series: [{ date: '2026-12-24', value: 900 }, { date: '2026-12-25', value: 1500 }] }

describe('medidas', () => {
  it('um ponto por dia, com vazio onde não houve registro', () => {
    const p = pontosDaMedida(base, '2026-12-25', 3)
    expect(p).toEqual([{ dia: '2026-12-23', valor: null }, { dia: '2026-12-24', valor: 900 }, { dia: '2026-12-25', valor: 1500 }])
  })
  it('soma recomeça do zero no dia seguinte', () => {
    expect(situacaoMedida(base, '2026-12-25')).toMatchObject({ valor: 1500, progresso: 75 })
    expect(situacaoMedida(base, '2026-12-26')).toMatchObject({ valor: 0, progresso: 0 })
  })
  it('leitura mantém a última e compara com a anterior', () => {
    expect(situacaoMedida({ ...base, mode: 'last' }, '2026-12-27')).toEqual({ valor: 1500, dia: '2026-12-25', diferenca: 600, progresso: null })
    expect(situacaoMedida({ ...base, mode: 'last', series: [] }, '2026-12-27').valor).toBeNull()
  })
})
