import type { Expense } from '../types'

/**
 * Aba Compras dos gastos: uma compra é um gasto comum (kind = 'purchase') —
 * entra no total do mês e aparece no Dia a dia — exibida aqui com link e
 * observações. Estes utilitários filtram e resumem as compras do mês aberto.
 */

/** Só as compras do mês (kind = 'purchase'), mantendo a ordem da API. */
export function comprasDoMes(gastos: Expense[]): Expense[] {
  return gastos.filter((g) => g.kind === 'purchase')
}

/** Quantidade e subtotal das compras, arredondado em centavos. */
export function resumoCompras(compras: Expense[]): { quantidade: number; subtotal: number } {
  const subtotal = Math.round(compras.reduce((s, g) => s + g.amount, 0) * 100) / 100
  return { quantidade: compras.length, subtotal }
}
