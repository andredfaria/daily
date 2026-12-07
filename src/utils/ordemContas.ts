import type { Bill } from '../types'

export type OrdemContas = 'vencimento' | 'cadastro'

// Vencimento: do mais próximo ao mais distante, pelo vencimento atual da conta
// (o do mês corrente ou o próximo, o mesmo do botão de pagar). Conta sem
// vencimento (inativa ou sem ocorrência) vai para o fim, na ordem de cadastro.
// Cadastro: a ordem em que a API devolve (mais recente primeiro).
export function ordenarContas(bills: Bill[], ordem: OrdemContas): Bill[] {
  if (ordem === 'cadastro') return bills
  return bills
    .map((b, i) => ({ b, i, data: b.ocorrencia_atual?.due_date?.slice(0, 10) ?? null }))
    .sort((x, y) => {
      if (x.data && y.data) {
        if (x.data !== y.data) return x.data < y.data ? -1 : 1
        return x.b.name.localeCompare(y.b.name, 'pt-BR')
      }
      if (x.data) return -1
      if (y.data) return 1
      return x.i - y.i
    })
    .map(({ b }) => b)
}
