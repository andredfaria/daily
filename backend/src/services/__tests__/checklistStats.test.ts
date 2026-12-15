import { computeItemStats, computeItemStreaks, type PollComItens } from '../checklistStats'

// Enquete legada (antes da recorrência por item): todas as metas do checklist
// entravam nela, então `items` nulo.
const legado = (selected: string[]): PollComItens => ({ selected, items: null })

describe('computeItemStats', () => {
  it('calcula marked_count, total_polls e pct de cada item', () => {
    const items = ['Tomar remédio', 'Beber água']
    const polls = [
      legado(['Tomar remédio', 'Beber água']),
      legado(['Tomar remédio']),
      legado(['Beber água']),
      legado(['Tomar remédio']),
    ]
    const result = computeItemStats(items, polls)
    expect(result).toEqual([
      { text: 'Tomar remédio', marked_count: 3, total_polls: 4, pct: 75 },
      { text: 'Beber água', marked_count: 2, total_polls: 4, pct: 50 },
    ])
  })

  it('ordena por pct decrescente', () => {
    const items = ['A', 'B', 'C']
    const polls = [legado(['B']), legado(['B']), legado(['C'])]
    const result = computeItemStats(items, polls)
    expect(result.map((r) => r.text)).toEqual(['B', 'C', 'A'])
  })

  it('retorna pct 0 e marked_count 0 quando não há polls no período', () => {
    const result = computeItemStats(['Item único'], [])
    expect(result).toEqual([{ text: 'Item único', marked_count: 0, total_polls: 0, pct: 0 }])
  })

  it('arredonda pct para o inteiro mais próximo', () => {
    const result = computeItemStats(['X'], [legado(['X']), legado([]), legado([])])
    expect(result[0].pct).toBe(33) // 1/3 = 33.33... -> 33
  })

  it('item fora da enquete do dia não entra no denominador', () => {
    const polls: PollComItens[] = [
      { selected: ['Academia'], items: ['Academia', 'Ler'] },
      { selected: ['Ler'], items: ['Ler'] }, // dia sem Academia na enquete
      { selected: [], items: ['Ler'] },
    ]
    const [academia, ler] = computeItemStats(['Academia', 'Ler'], polls)

    expect(academia).toEqual({ text: 'Academia', marked_count: 1, total_polls: 1, pct: 100 })
    expect(ler).toEqual({ text: 'Ler', marked_count: 1, total_polls: 3, pct: 33 })
  })

  it('mistura enquetes legadas e novas usando o denominador certo para cada meta', () => {
    const polls: PollComItens[] = [
      legado(['A', 'B']),
      { selected: ['A'], items: ['A'] }, // B não estava na enquete
    ]
    const [a, b] = computeItemStats(['A', 'B'], polls)
    expect(a.total_polls).toBe(2)
    expect(b.total_polls).toBe(1)
    // B só entrou na enquete legada (e foi marcado nela).
    expect(b.marked_count).toBe(1)
    expect(b.pct).toBe(100)
  })
})

describe('computeItemStreaks', () => {
  it('conta sequência simples sem quebras', () => {
    const result = computeItemStreaks(['Tomar remédio'], [
      legado(['Tomar remédio']),
      legado(['Tomar remédio']),
      legado(['Tomar remédio']),
    ])
    expect(result).toEqual([{ text: 'Tomar remédio', current: 3, best: 3 }])
  })

  it('quebra a sequência quando o item não é marcado, mas mantém o recorde anterior', () => {
    const result = computeItemStreaks(['Item'], [
      legado(['Item']),
      legado(['Item']),
      legado([]),
      legado(['Item']),
    ])
    expect(result).toEqual([{ text: 'Item', current: 1, best: 2 }])
  })

  it('dia em que o item não foi enviado na enquete não quebra a sequência', () => {
    const result = computeItemStreaks(['Academia'], [
      { selected: ['Academia'], items: ['Academia'] },
      { selected: [], items: ['Ler'] }, // fim de semana sem Academia
      { selected: ['Academia'], items: ['Academia'] },
    ])
    expect(result).toEqual([{ text: 'Academia', current: 2, best: 2 }])
  })

  it('recorde igual à sequência atual quando ela é a maior já vista', () => {
    const result = computeItemStreaks(['Item'], [
      legado(['Item']),
      legado([]),
      legado(['Item']),
      legado(['Item']),
      legado(['Item']),
    ])
    expect(result).toEqual([{ text: 'Item', current: 3, best: 3 }])
  })

  it('retorna zero para lista de polls vazia', () => {
    const result = computeItemStreaks(['Item único'], [])
    expect(result).toEqual([{ text: 'Item único', current: 0, best: 0 }])
  })

  it('calcula sequências independentes para múltiplos itens no mesmo poll', () => {
    const result = computeItemStreaks(['A', 'B'], [
      legado(['A', 'B']),
      legado(['A']),
      legado(['A', 'B']),
    ])
    expect(result).toEqual([
      { text: 'A', current: 3, best: 3 },
      { text: 'B', current: 1, best: 1 },
    ])
  })
})
