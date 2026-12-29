import { describe, it, expect } from 'vitest'
import {
  descreverEnvios,
  diasComEnquete,
  diasComEnvio,
  diasDaRecorrencia,
  diasEfetivosDoItem,
  enviosDoDia,
  itensAtivosNoDia,
  rotuloDias,
  rotuloEfetivoDoItem,
  rotuloHorarios,
  rotuloModoDoItem,
} from '../checklistDias'

describe('diasDaRecorrencia', () => {
  it('daily é a semana inteira e weekdays é segunda a sexta', () => {
    expect(diasDaRecorrencia('daily', null)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(diasDaRecorrencia('weekdays', null)).toEqual([1, 2, 3, 4, 5])
  })

  it('custom ordena e remove repetidos; sem dias válidos cai na semana inteira', () => {
    expect(diasDaRecorrencia('custom', [5, 1, 5])).toEqual([1, 5])
    expect(diasDaRecorrencia('custom', [])).toEqual([0, 1, 2, 3, 4, 5, 6])
  })
})

describe('diasEfetivosDoItem', () => {
  it('inherit segue o checklist', () => {
    expect(diasEfetivosDoItem({ recurrence_type: 'inherit' }, { recurrence_type: 'weekdays' })).toEqual([1, 2, 3, 4, 5])
  })

  it('meta com dias próprios pode estender além do padrão', () => {
    expect(diasEfetivosDoItem({ recurrence_type: 'daily' }, { recurrence_type: 'weekdays' }))
      .toEqual([0, 1, 2, 3, 4, 5, 6])
  })
})

describe('itensAtivosNoDia e diasComEnquete', () => {
  const checklist = { recurrence_type: 'weekdays' as const, recurrence_days: null }
  const itens = [
    { text: 'Academia', recurrence_type: 'custom' as const, recurrence_days: [1, 3, 5] },
    { text: 'Ler', recurrence_type: 'inherit' as const, recurrence_days: null },
    { text: 'Alongar', recurrence_type: 'daily' as const, recurrence_days: null },
  ]

  it('lista só as metas ativas no dia', () => {
    expect(itensAtivosNoDia(itens, checklist, 1).map((i) => i.text)).toEqual(['Academia', 'Ler', 'Alongar'])
    expect(itensAtivosNoDia(itens, checklist, 6).map((i) => i.text)).toEqual(['Alongar'])
  })

  it('só dias com duas ou mais metas viram dia de enquete', () => {
    // Nos fins de semana só a meta diária está ativa.
    expect(diasComEnquete(itens, checklist)).toEqual([1, 2, 3, 4, 5])
  })

  it('dias com uma meta só entram no envio (mensagem)', () => {
    expect(diasComEnvio(itens, checklist)).toEqual([0, 1, 2, 3, 4, 5, 6])
  })
})

describe('rótulos', () => {
  it('rotuloDias resume os conjuntos mais comuns', () => {
    expect(rotuloDias([0, 1, 2, 3, 4, 5, 6])).toBe('Todos os dias')
    expect(rotuloDias([1, 2, 3, 4, 5])).toBe('Dias úteis')
    expect(rotuloDias([0, 6])).toBe('Fim de semana')
    expect(rotuloDias([5, 1, 3])).toBe('Seg, Qua, Sex')
    expect(rotuloDias([])).toBe('Nenhum dia')
  })

  it('rotuloModoDoItem mostra o modo escolhido', () => {
    expect(rotuloModoDoItem({ recurrence_type: 'inherit' })).toBe('Padrão do checklist')
    expect(rotuloModoDoItem({ recurrence_type: 'weekdays' })).toBe('Dias úteis')
    expect(rotuloModoDoItem({ recurrence_type: 'custom', recurrence_days: [1, 3] })).toBe('Seg, Qua')
  })

  it('meta personalizada com um dia vira "1x por semana"', () => {
    expect(rotuloModoDoItem({ recurrence_type: 'custom', recurrence_days: [1] })).toBe('1x por semana · Seg')
  })

  it('rotuloEfetivoDoItem expande o padrão para os herdeiros', () => {
    expect(rotuloEfetivoDoItem({ recurrence_type: 'inherit' }, { recurrence_type: 'weekdays' }))
      .toBe('Padrão · Dias úteis')
  })
})

describe('horário próprio por meta', () => {
  const itens = [{ send_hour: null }, { send_hour: null }, { send_hour: 20, recurrence_type: 'weekdays' as const }]

  it('conta as metas de cada horário no dia', () => {
    expect(enviosDoDia(itens, { recurrence_type: 'daily' }, 8, 3)).toEqual([{ hora: 8, qtd: 2 }, { hora: 20, qtd: 1 }])
    expect(enviosDoDia(itens, { recurrence_type: 'daily' }, 8, 0)).toEqual([{ hora: 8, qtd: 2 }])
  })

  it('escreve os horários', () => {
    expect(rotuloHorarios(itens, 8)).toBe('08h e 20h')
    expect(rotuloHorarios([], 7)).toBe('07h')
    expect(descreverEnvios([{ hora: 8, itens: ['a', 'b'] }, { hora: 20, itens: ['c'] }])).toBe('às 08h com 2 metas e às 20h com 1 meta')
  })
})
