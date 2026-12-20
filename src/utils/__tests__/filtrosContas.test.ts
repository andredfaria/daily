import { describe, expect, it } from 'vitest'
import { FILTROS_CONTAS_PADRAO, lerFiltrosContas } from '../filtrosContas'

describe('lerFiltrosContas', () => {
  it('padrão da tela sempre abre em "A pagar"', () => {
    expect(FILTROS_CONTAS_PADRAO.pagamentoFilter).toBe('pendente')
    expect(lerFiltrosContas(null)).toEqual(FILTROS_CONTAS_PADRAO)
    expect(lerFiltrosContas('')).toEqual(FILTROS_CONTAS_PADRAO)
  })

  it('lê todos os filtros salvos', () => {
    const salvos = {
      recurrenceFilter: 'monthly',
      activeFilter: 'inactive',
      pagamentoFilter: 'pendente',
      categoryFilter: 'moradia',
      ordem: 'cadastro',
    }
    expect(lerFiltrosContas(JSON.stringify(salvos))).toEqual(salvos)
    expect(lerFiltrosContas(salvos)).toEqual(salvos)
  })

  it('ignora pagamentoFilter salvo (inclusive "all" antigo) e força "pendente"', () => {
    const base = {
      recurrenceFilter: 'weekly',
      activeFilter: 'inactive',
      categoryFilter: 'moradia',
      ordem: 'cadastro',
    }

    for (const salvo of ['all', 'paga', 'pendente'] as const) {
      const esperado = { ...base, pagamentoFilter: 'pendente' }
      expect(lerFiltrosContas(JSON.stringify({ ...base, pagamentoFilter: salvo }))).toEqual(esperado)
      expect(lerFiltrosContas({ ...base, pagamentoFilter: salvo })).toEqual(esperado)
    }
  })

  it('JSON corrompido ou tipo inesperado volta ao padrão', () => {
    expect(lerFiltrosContas('{quebrado')).toEqual(FILTROS_CONTAS_PADRAO)
    expect(lerFiltrosContas(42)).toEqual(FILTROS_CONTAS_PADRAO)
    expect(lerFiltrosContas([])).toEqual(FILTROS_CONTAS_PADRAO)
  })

  it('campos inválidos caem no padrão sem descartar os válidos', () => {
    const resultado = lerFiltrosContas({
      recurrenceFilter: 'inventada',
      activeFilter: 'all',
      pagamentoFilter: 'paga',
      categoryFilter: '   ',
      ordem: 'aleatoria',
    })
    expect(resultado).toEqual({
      recurrenceFilter: 'all',
      activeFilter: 'all',
      pagamentoFilter: 'pendente',
      categoryFilter: 'all',
      ordem: 'vencimento',
    })
  })

  it('aceita categoria criada pelo usuário como texto livre', () => {
    expect(lerFiltrosContas({ categoryFilter: 'uuid-da-categoria' }).categoryFilter).toBe('uuid-da-categoria')
  })
})
