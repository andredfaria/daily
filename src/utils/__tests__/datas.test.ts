import { describe, expect, it } from 'vitest'
import { diaDaSemana, somarDias, tituloDoDia } from '../datas'
import { modoDaRepeticao, quandoSai } from '../lembretes'

describe('datas em lista', () => {
  it('soma dias atravessando mês e ano', () => {
    expect(somarDias('2026-12-30', 3)).toBe('2027-01-02')
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('dá nome ao dia', () => {
    expect(tituloDoDia('2026-12-26', '2026-12-26')).toBe('Hoje')
    expect(tituloDoDia('2026-12-25', '2026-12-26')).toBe('Ontem')
    expect(tituloDoDia('2026-12-24', '2026-12-26')).toBe('Quinta, 24 de dezembro')
    expect(tituloDoDia('2025-03-01', '2026-12-26')).toBe('Sábado, 1 de março de 2025')
    expect(diaDaSemana('2026-12-26')).toBe('sábado')
  })
})

describe('lembretes', () => {
  it('diz quando sai', () => {
    const em = (data: string) => quandoSai({ data, hora: '09:00' }, '2026-12-26')
    expect(em('2026-12-26')).toBe('hoje às 09:00')
    expect(em('2026-12-27')).toBe('amanhã às 09:00')
    expect(em('2026-12-31')).toBe('quinta, 31/12 às 09:00')
    expect(em('2027-01-08')).toBe('sexta, 08/01/2027 às 09:00')
  })

  it('reconhece o modo da repetição', () => {
    expect(modoDaRepeticao({ tipo: 'once' })).toBe('uma_vez')
    expect(modoDaRepeticao({ tipo: 'weekly', dias: [0, 1, 2, 3, 4, 5, 6] })).toBe('todo_dia')
    expect(modoDaRepeticao({ tipo: 'weekly', dias: [1, 3] })).toBe('semana')
    expect(modoDaRepeticao({ tipo: 'monthly', dia: 5 })).toBe('mes')
  })
})
