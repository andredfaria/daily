import { centavos } from './datas'
import { formatBRL } from './whatsappCommands'

/** Aviso quando o valor pago de uma conta foge da média dos últimos pagamentos. */

/** Quantos pagamentos anteriores formam a média, e o mínimo para comparar. */
const JANELA = 3
const MINIMO = 2

export interface Variacao {
  /** Percentual em relação à média; negativo quando ficou mais barata. */
  pct: number
  media: number
  /** Pagamentos usados na média. */
  base: number
}

/** `anteriores` do mais recente para o mais antigo. */
export function calcularVariacao(valor: number, anteriores: number[]): Variacao | null {
  const usados = anteriores.slice(0, JANELA)
  if (usados.length < MINIMO) return null
  const media = usados.reduce((s, v) => s + v, 0) / usados.length
  if (!(media > 0)) return null
  return { pct: Math.round(((valor - media) / media) * 100), media: centavos(media), base: usados.length }
}

/** limite null = aviso desligado. */
export const passouDoLimite = (v: Variacao | null, limitePct: number | null): v is Variacao =>
  v !== null && limitePct !== null && limitePct > 0 && Math.abs(v.pct) >= limitePct

export function textoVariacao(v: Variacao): string {
  const rumo = v.pct > 0 ? 'acima' : 'abaixo'
  return `${v.pct > 0 ? '📈' : '📉'} ${Math.abs(v.pct)}% ${rumo} da média dos últimos ${v.base} pagamentos (${formatBRL(v.media)}).`
}
