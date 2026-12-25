// Conta variável fora do normal: conta pura (o banco fica em variacaoConta.ts).

export const MAXIMO_PAGAMENTOS = 6
/** Com menos que isto, "a média" é só um ou dois meses quaisquer. */
export const MINIMO_PAGAMENTOS = 3
/** Diferença, para cima ou para baixo, a partir da qual vale avisar. */
export const LIMIAR_VARIACAO_PCT = 20

export interface VariacaoDaConta {
  /** Positivo = acima da média. */
  pct: number
  media: number
  pagamentos: number
}

/** null quando falta histórico ou a diferença está dentro do normal. */
export function compararComMedia(valor: number, anteriores: number[]): VariacaoDaConta | null {
  if (anteriores.length < MINIMO_PAGAMENTOS) return null
  const media = Math.round((anteriores.reduce((s, v) => s + v, 0) / anteriores.length) * 100) / 100
  if (!(media > 0)) return null
  const pct = Math.round(((valor - media) / media) * 100)
  return Math.abs(pct) > LIMIAR_VARIACAO_PCT ? { pct, media, pagamentos: anteriores.length } : null
}
