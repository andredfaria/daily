import pool from '../db'
import { CategoriaDoUsuario, montarCategorias } from './expenseCategories'

/** Categorias de gasto do usuário: as padrão (com os ajustes dele) e as que ele criou. */
export async function carregarCategorias(userId: string): Promise<CategoriaDoUsuario[]> {
  const [[linhas], [limites]]: any = await Promise.all([
    pool.query('SELECT id, base_key, name, icon, hidden FROM expense_categories WHERE user_id = ?', [userId]),
    pool.query('SELECT category, monthly_limit FROM category_budgets WHERE user_id = ?', [userId]),
  ])
  const porCategoria = new Map<string, number>(limites.map((l: any) => [l.category, Number(l.monthly_limit)]))
  return montarCategorias(linhas).map((c) => ({ ...c, limite: porCategoria.get(c.key) ?? null }))
}

export const chavesOcultas = (categorias: CategoriaDoUsuario[]): Set<string> =>
  new Set(categorias.filter((c) => c.oculta).map((c) => c.key))
