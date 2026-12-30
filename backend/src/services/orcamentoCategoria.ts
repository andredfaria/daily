import { formatBRL } from './whatsappCommands'
import { centavos } from './datas'
import { nivelDoAviso } from './limiteCategoria'

/**
 * Limite mensal por categoria: situação no mês e a linha da resposta do /gasto.
 * O nível e o texto do aviso das 9h ficam em limiteCategoria.ts.
 */

export interface OrcamentoCategoria {
  category: string
  limite: number
  gasto: number
  pct: number
  /** Negativo quando estourou. */
  restante: number
}

export function montarOrcamento(category: string, limite: number, gasto: number): OrcamentoCategoria {
  return {
    category,
    limite: centavos(limite),
    gasto: centavos(gasto),
    // Para baixo: 99,7% não aparece como 100% enquanto ainda sobra dinheiro.
    pct: Math.floor((gasto / limite) * 100 + 1e-9),
    restante: centavos(limite - gasto),
  }
}

/** Linha do /gasto: quanto a categoria já usou do limite, ou só o total dela. */
export function linhaCategoriaNoGasto(
  nome: string, totalNaCategoria: number, orcamento: OrcamentoCategoria | null, quando = 'no mês',
): string {
  if (!orcamento) return `${nome} ${quando}: ${formatBRL(totalNaCategoria)}`
  const base = `${nome} ${quando}: ${formatBRL(orcamento.gasto)} de ${formatBRL(orcamento.limite)} (${orcamento.pct}%)`
  if (orcamento.restante <= 0) return orcamento.restante < 0 ? `🔴 ${base}, ${formatBRL(-orcamento.restante)} acima do limite` : `🔴 ${base}, limite atingido`
  return nivelDoAviso({ total: orcamento.gasto, limite: orcamento.limite }) ? `🟡 ${base}, restam ${formatBRL(orcamento.restante)}` : base
}
