import { describe, it, expect } from 'vitest'
import { estadoDoItem, resumirHistorico, resumirItem } from '../ChecklistHeatmap'

describe('estadoDoItem', () => {
  it('sem poll no dia é sem envio', () => {
    expect(estadoDoItem(undefined, 'Beber água')).toBe('empty')
  })

  it('poll enviado sem o item marcado é não marcado', () => {
    expect(estadoDoItem({ poll_date: '2026-09-01', completion_pct: 50, selected_options: ['Ler'] }, 'Beber água'))
      .toBe('unchecked')
  })

  it('item presente nas opções marcadas é marcado', () => {
    expect(estadoDoItem({ poll_date: '2026-09-01', completion_pct: 50, selected_options: ['Beber água'] }, 'Beber água'))
      .toBe('checked')
  })

  it('selected_options nulo conta como nada marcado', () => {
    const dia = { poll_date: '2026-09-01', completion_pct: 0, selected_options: null as unknown as string[] }
    expect(estadoDoItem(dia, 'Beber água')).toBe('unchecked')
  })

  it('meta fora da enquete do dia é não programada, não não marcada', () => {
    const dia = { poll_date: '2026-09-01', completion_pct: 50, selected_options: [], items: ['Ler'] }
    expect(estadoDoItem(dia, 'Academia')).toBe('not_scheduled')
    expect(estadoDoItem(dia, 'Ler')).toBe('unchecked')
  })

  it('enquete legada (sem lista de itens) vale para todas as metas', () => {
    const dia = { poll_date: '2026-09-01', completion_pct: 50, selected_options: ['Ler'], items: null }
    expect(estadoDoItem(dia, 'Academia')).toBe('unchecked')
  })
})

describe('resumirItem', () => {
  it('conta dias marcados e dias em que a meta estava programada', () => {
    const r = resumirItem([
      { poll_date: '2026-09-01', completion_pct: 100, selected_options: ['A', 'B'] },
      { poll_date: '2026-09-02', completion_pct: 50, selected_options: ['B'] },
      { poll_date: '2026-09-03', completion_pct: 0, selected_options: [] },
    ], 'A')
    expect(r).toEqual({ marcados: 1, programados: 3 })
  })

  it('dia em que a meta não foi enviada não entra no denominador', () => {
    const r = resumirItem([
      { poll_date: '2026-09-01', completion_pct: 100, selected_options: ['Academia'], items: ['Academia'] },
      { poll_date: '2026-09-02', completion_pct: 0, selected_options: [], items: ['Ler'] },
    ], 'Academia')
    expect(r).toEqual({ marcados: 1, programados: 1 })
  })
})

describe('resumirHistorico', () => {
  it('conta dias completos e dias com envio', () => {
    const r = resumirHistorico([
      { poll_date: '2026-09-01', completion_pct: 100, selected_options: [] },
      { poll_date: '2026-09-02', completion_pct: 50, selected_options: [] },
      { poll_date: '2026-09-03T00:00:00.000Z', completion_pct: 100, selected_options: [] },
    ])
    expect(r).toEqual({ completos: 2, enviados: 3 })
  })

  it('aceita porcentagem vinda como string do MySQL', () => {
    const r = resumirHistorico([{ poll_date: '2026-09-01', completion_pct: '100.00' as unknown as number, selected_options: [] }])
    expect(r.completos).toBe(1)
  })

  it('histórico vazio zera tudo', () => {
    expect(resumirHistorico([])).toEqual({ completos: 0, enviados: 0 })
  })
})
