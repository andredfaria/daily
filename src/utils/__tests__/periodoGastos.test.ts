import { describe, expect, it } from 'vitest'
import { atalhosPeriodo, resumoPeriodo, validarPeriodo } from '../periodoGastos'

const g = (spent_on: string, amount: number) => ({ spent_on, amount })

describe('validarPeriodo', () => {
  it('aceita do dia 3 ao dia 10 e período que vira o mês', () => {
    expect(validarPeriodo('2026-12-03', '2026-12-10')).toBeNull()
    expect(validarPeriodo('2026-11-25', '2026-12-05')).toBeNull()
  })

  it('recusa fim antes do início, data vazia e mais de 366 dias', () => {
    expect(validarPeriodo('2026-12-10', '2026-12-03')).toContain('antes')
    expect(validarPeriodo('', '2026-12-03')).toContain('datas')
    expect(validarPeriodo('2025-12-01', '2026-12-02')).toContain('366')
  })
})

describe('resumoPeriodo', () => {
  it('soma só os dias do período, inclusive as pontas', () => {
    const r = resumoPeriodo(
      [g('2026-12-02', 999), g('2026-12-03', 10), g('2026-12-05', 30), g('2026-12-05', 20.5), g('2026-12-10', 40), g('2026-12-11', 999)],
      { inicio: '2026-12-03', fim: '2026-12-10' },
      '2026-12-13',
    )
    expect(r).toEqual({
      total: 100.5,
      quantidade: 4,
      diasDecorridos: 8,
      diasComGasto: 3,
      mediaPorDia: 12.56,
      maiorDia: { dia: '2026-12-05', total: 50.5 },
    })
  })

  it('período que ainda não acabou divide só pelos dias até hoje', () => {
    const r = resumoPeriodo([g('2026-12-11', 60)], { inicio: '2026-12-11', fim: '2026-12-20' }, '2026-12-13')
    expect(r.diasDecorridos).toBe(3)
    expect(r.mediaPorDia).toBe(20)
  })

  it('período no futuro não tem média', () => {
    const r = resumoPeriodo([], { inicio: '2026-12-20', fim: '2026-12-25' }, '2026-12-13')
    expect(r).toMatchObject({ total: 0, diasDecorridos: 0, mediaPorDia: 0, maiorDia: null })
  })
})

describe('atalhosPeriodo', () => {
  // 13/12/2026 é domingo.
  it('semana começa na segunda e os "últimos N dias" contam hoje', () => {
    const [semana, sete, , trinta] = atalhosPeriodo('2026-12-13')
    expect(semana).toMatchObject({ inicio: '2026-12-07', fim: '2026-12-13' })
    expect(sete).toMatchObject({ inicio: '2026-12-07', fim: '2026-12-13' })
    expect(trinta).toMatchObject({ inicio: '2026-11-14', fim: '2026-12-13' })
  })
})
