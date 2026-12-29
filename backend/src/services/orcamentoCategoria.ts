import { formatBRL } from './whatsappCommands'
import { centavos } from './datas'

/** Limite mensal por categoria de gasto: parte pura (situação e textos). */

/** Avisos saem ao passar de 80% e ao chegar em 100%. */
export type NivelOrcamento = 0 | 80 | 100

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

export function nivelDoOrcamento(o: Pick<OrcamentoCategoria, 'pct'>): NivelOrcamento {
  if (o.pct >= 100) return 100
  return o.pct >= 80 ? 80 : 0
}

/** Travas do aviso: uma por mês, categoria e nível. */
export const chaveDoAviso = (mes: string, category: string, nivel: NivelOrcamento): string =>
  `${mes}:${category}:${nivel}`

function linha(o: OrcamentoCategoria, nome: string): string {
  const uso = `*${nome}*: ${formatBRL(o.gasto)} de ${formatBRL(o.limite)} (${o.pct}%)`
  if (o.restante < 0) return `🔴 ${uso}, ${formatBRL(-o.restante)} acima`
  if (o.restante === 0) return `🔴 ${uso}, limite atingido`
  return `🟡 ${uso}, restam ${formatBRL(o.restante)}`
}

export function textoAlertaCategorias(itens: OrcamentoCategoria[], nomeDe: (key: string) => string): string {
  return (
    '⚠️ *Limite por categoria — Rotina*\n\n' +
    [...itens].sort((a, b) => b.pct - a.pct).map((o) => linha(o, nomeDe(o.category))).join('\n')
  )
}

/** Linha do /gasto: quanto a categoria já usou do limite, ou só o total dela. */
export function linhaCategoriaNoGasto(
  nome: string, totalNaCategoria: number, orcamento: OrcamentoCategoria | null, quando = 'no mês',
): string {
  if (!orcamento) return `${nome} ${quando}: ${formatBRL(totalNaCategoria)}`
  const base = `${nome} ${quando}: ${formatBRL(orcamento.gasto)} de ${formatBRL(orcamento.limite)} (${orcamento.pct}%)`
  const nivel = nivelDoOrcamento(orcamento)
  if (nivel === 100) return orcamento.restante < 0 ? `🔴 ${base}, ${formatBRL(-orcamento.restante)} acima do limite` : `🔴 ${base}, limite atingido`
  return nivel === 80 ? `🟡 ${base}, restam ${formatBRL(orcamento.restante)}` : base
}
