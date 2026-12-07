import { describe, expect, it } from 'vitest'
import type { Bill } from '../../types'
import { ordenarContas } from '../ordemContas'

const conta = (name: string, due?: string): Bill =>
  ({
    id: name,
    name,
    ocorrencia_atual: due
      ? { id: name, bill_id: name, due_date: due, amount: 0, amount_is_actual: 0, paid_at: null, paid_source: null }
      : null,
  }) as Bill

describe('ordenarContas', () => {
  it('ordena do vencimento mais próximo ao mais distante', () => {
    const r = ordenarContas([conta('c', '2026-12-20'), conta('a', '2026-12-05'), conta('b', '2027-01-03')], 'vencimento')
    expect(r.map((b) => b.name)).toEqual(['a', 'c', 'b'])
  })

  it('aceita due_date com hora', () => {
    const r = ordenarContas([conta('x', '2026-12-20T03:00:00.000Z'), conta('y', '2026-12-10')], 'vencimento')
    expect(r.map((b) => b.name)).toEqual(['y', 'x'])
  })

  it('empate no dia vai por nome; sem vencimento fica no fim na ordem original', () => {
    const r = ordenarContas([conta('sem1'), conta('Luz', '2026-12-10'), conta('sem2'), conta('Água', '2026-12-10')], 'vencimento')
    expect(r.map((b) => b.name)).toEqual(['Água', 'Luz', 'sem1', 'sem2'])
  })

  it('cadastro mantém a ordem da API', () => {
    const lista = [conta('b', '2027-01-01'), conta('a', '2026-12-01')]
    expect(ordenarContas(lista, 'cadastro')).toBe(lista)
  })
})
