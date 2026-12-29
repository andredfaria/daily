import { progressoSemanal, type MarcasDoDia } from '../metaSemanal'

// 2026-12-20 é domingo; a semana vai até sábado, 26.
const dia = (data: string, ...marcados: string[]): MarcasDoDia => ({ data, marcados })

describe('progressoSemanal', () => {
  it('conta só a semana de hoje, de domingo a sábado', () => {
    const dias = [dia('2026-12-19', 'Academia'), dia('2026-12-20', 'Academia'), dia('2026-12-22', 'Ler'), dia('2026-12-26', 'Academia', 'Ler')]
    expect(progressoSemanal('Academia', 3, dias, '2026-12-26')).toEqual({ feitos: 2, semanasSeguidas: 0 })
  })

  it('a semana em andamento não quebra a sequência das que bateram a meta', () => {
    const dias = [
      dia('2026-12-07', 'Academia'), dia('2026-12-08', 'Academia'), // semana de 06/12
      dia('2026-12-14', 'Academia'), dia('2026-12-16', 'Academia'), // semana de 13/12
    ]
    expect(progressoSemanal('Academia', 2, dias, '2026-12-21')).toEqual({ feitos: 0, semanasSeguidas: 2 })
    expect(progressoSemanal('Academia', 2, [...dias, dia('2026-12-20', 'Academia'), dia('2026-12-21', 'Academia')], '2026-12-21'))
      .toEqual({ feitos: 2, semanasSeguidas: 3 })
  })

  it('semana passada abaixo da meta zera a sequência', () => {
    const dias = [dia('2026-12-07', 'Academia'), dia('2026-12-08', 'Academia'), dia('2026-12-14', 'Academia')]
    expect(progressoSemanal('Academia', 2, dias, '2026-12-21').semanasSeguidas).toBe(0)
  })
})
