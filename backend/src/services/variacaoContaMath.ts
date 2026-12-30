// Conta variável fora do normal: conta pura (o banco fica em variacaoContaStore.ts).

export const MAXIMO_PAGAMENTOS = 6
/** Com menos que isto, "a média" é só um ou dois meses quaisquer. */
export const MINIMO_PAGAMENTOS = 3
/** Diferença, para cima ou para baixo, acima da qual vale avisar. A pessoa muda em Configurações. */
export const LIMIAR_VARIACAO_PCT = 20

export interface VariacaoDaConta {
  /** Positivo = acima da média. */
  pct: number
  media: number
  pagamentos: number
}

/** null quando falta histórico ou a diferença está dentro do normal. */
/** `anteriores` do mais recente para o mais antigo. */
export function compararComMedia(valor: number, todos: number[], limiar = LIMIAR_VARIACAO_PCT): VariacaoDaConta | null {
  const anteriores = todos.slice(0, MAXIMO_PAGAMENTOS)
  if (anteriores.length < MINIMO_PAGAMENTOS) return null
  const media = Math.round((anteriores.reduce((s, v) => s + v, 0) / anteriores.length) * 100) / 100
  if (!(media > 0)) return null
  const pct = Math.round(((valor - media) / media) * 100)
  return Math.abs(pct) > limiar ? { pct, media, pagamentos: anteriores.length } : null
}
