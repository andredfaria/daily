import client from './client'
import type { Expense, ExpensesResponse, OrcamentoCategoria } from '../types'
import type { CategoriaGasto } from '../utils/categoriasGasto'

/** category vazio na criação: o backend deduz pela descrição. */
export interface DadosGasto {
  amount: number
  description: string
  category?: string
  spent_on: string
  /** 'purchase' grava na aba Compras; omitted mantém o que já existe. */
  kind?: 'expense' | 'purchase'
  product_url?: string | null
  notes?: string | null
}

export const expensesApi = {
  list: async (month: string): Promise<ExpensesResponse> => {
    const res = await client.get<ExpensesResponse>('/expenses', { params: { month } })
    return res.data
  },

  /** Intervalo livre, de `from` a `to` inclusive (até 366 dias). */
  periodo: async (from: string, to: string): Promise<ExpensesResponse> => {
    const res = await client.get<ExpensesResponse>('/expenses', { params: { from, to } })
    return res.data
  },

  /** Devolve o limite da categoria já com o gasto novo; null se ela não tem limite. */
  create: async (data: DadosGasto): Promise<OrcamentoCategoria | null> => {
    const res = await client.post<{ orcamento: OrcamentoCategoria | null }>('/expenses', data)
    return res.data.orcamento
  },

  update: async (id: string, data: DadosGasto): Promise<void> => {
    await client.patch(`/expenses/${id}`, data)
  },

  /** Devolve o gasto apagado inteiro: é o que `restaurar` recebe para desfazer. */
  delete: async (id: string): Promise<Expense> => {
    const res = await client.delete<Expense>(`/expenses/${id}`)
    return res.data
  },

  restaurar: async (apagado: Expense): Promise<void> => {
    await client.post('/expenses/restaurar', apagado)
  },

  categorias: async (): Promise<CategoriaGasto[]> => {
    const res = await client.get<CategoriaGasto[]>('/expenses/categories')
    return res.data
  },

  criarCategoria: async (data: { name: string; icon: string }): Promise<CategoriaGasto[]> => {
    const res = await client.post<CategoriaGasto[]>('/expenses/categories', data)
    return res.data
  },

  atualizarCategoria: async (key: string, data: { name?: string; icon?: string; hidden?: boolean; limit?: number | null }): Promise<CategoriaGasto[]> => {
    const res = await client.patch<CategoriaGasto[]>(`/expenses/categories/${encodeURIComponent(key)}`, data)
    return res.data
  },

  apagarCategoria: async (key: string): Promise<{ gastosMovidos: number; contasMovidas: number; categorias: CategoriaGasto[] }> => {
    const res = await client.delete(`/expenses/categories/${encodeURIComponent(key)}`)
    return res.data
  },
}
