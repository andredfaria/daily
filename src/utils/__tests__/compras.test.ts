import { describe, it, expect } from 'vitest'
import { comprasDoMes, resumoCompras } from '../compras'
import type { Expense } from '../../types'

const gasto = (overrides: Partial<Expense>): Expense => ({
  id: 'g1',
  amount: 10,
  description: 'Café',
  category: 'alimentacao',
  spent_on: '2026-12-01',
  source: 'app',
  kind: 'expense',
  product_url: null,
  notes: null,
  created_at: '2026-12-01T10:00:00',
  ...overrides,
})

describe('comprasDoMes', () => {
  it('fica só com kind = purchase', () => {
    const lista = [
      gasto({ id: '1' }),
      gasto({ id: '2', kind: 'purchase', description: 'Fone' }),
      gasto({ id: '3', kind: 'purchase', description: 'Teclado' }),
    ]
    expect(comprasDoMes(lista).map((c) => c.id)).toEqual(['2', '3'])
  })

  it('mantém a ordem da API (mais recente primeiro)', () => {
    const lista = [
      gasto({ id: 'a', kind: 'purchase' }),
      gasto({ id: 'b', kind: 'expense' }),
      gasto({ id: 'c', kind: 'purchase' }),
    ]
    expect(comprasDoMes(lista).map((c) => c.id)).toEqual(['a', 'c'])
  })

  it('lista vazia devolve lista vazia', () => {
    expect(comprasDoMes([])).toEqual([])
  })
})

describe('resumoCompras', () => {
  it('soma quantidade e subtotal', () => {
    const compras = [
      gasto({ amount: 99.9, kind: 'purchase' }),
      gasto({ amount: 0.1, kind: 'purchase' }),
    ]
    expect(resumoCompras(compras)).toEqual({ quantidade: 2, subtotal: 100 })
  })

  it('arredonda o subtotal em centavos (evita 0.30000000000000004)', () => {
    const compras = [gasto({ amount: 0.1, kind: 'purchase' }), gasto({ amount: 0.2, kind: 'purchase' })]
    expect(resumoCompras(compras).subtotal).toBe(0.3)
  })

  it('sem compras, zera', () => {
    expect(resumoCompras([])).toEqual({ quantidade: 0, subtotal: 0 })
  })
})
