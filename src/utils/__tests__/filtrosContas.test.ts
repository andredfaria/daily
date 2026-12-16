import { describe, expect, it } from 'vitest'
import { FILTROS_CONTAS_PADRAO, lerFiltrosContas } from '../filtrosContas'

describe('lerFiltrosContas', () => {
  it('sem nada salvo devolve os padrões da tela', () => {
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
      pagamentoFilter: 'paga',
      categoryFilter: 'all',
      ordem: 'vencimento',
    })
  })

  it('aceita categoria criada pelo usuário como texto livre', () => {
    expect(lerFiltrosContas({ categoryFilter: 'uuid-da-categoria' }).categoryFilter).toBe('uuid-da-categoria')
  })
})
