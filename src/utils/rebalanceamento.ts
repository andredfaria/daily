import type { AlocacaoAlvo, ClasseAtivo } from '../types'

export const CLASSES: ClasseAtivo[] = ['stock', 'fii', 'crypto', 'renda_fixa']

export const temMeta = (alvo: AlocacaoAlvo): boolean => CLASSES.some((c) => alvo[c] > 0)
export const somaDasMetas = (alvo: AlocacaoAlvo): number => CLASSES.reduce((s, c) => s + alvo[c], 0)

export interface Comparacao {
  classe: ClasseAtivo
  valor: number
  pct: number
  alvoPct: number
  /** Quanto falta (positivo) ou sobra (negativo) para a meta, no patrimônio de hoje. */
  diferenca: number
}

/** Classes com dinheiro ou com meta, na ordem fixa. */
export function compararComMeta(valores: AlocacaoAlvo, alvo: AlocacaoAlvo): Comparacao[] {
  const total = somaDasMetas(valores)
  return CLASSES.filter((c) => valores[c] > 0 || alvo[c] > 0).map((classe) => ({
    classe,
    valor: valores[classe],
    pct: total > 0 ? (valores[classe] / total) * 100 : 0,
    alvoPct: alvo[classe],
    diferenca: (alvo[classe] / 100) * total - valores[classe],
  }))
}

/**
 * Divide um aporte entre as classes que ficam abaixo da meta depois dele, sem
 * vender nada. Se o aporte não cobre tudo, cada uma recebe na proporção do que
 * falta. O total bate com o aporte, com o centavo que sobra na maior parte.
 */
export function sugerirAporte(valores: AlocacaoAlvo, alvo: AlocacaoAlvo, aporte: number): Array<{ classe: ClasseAtivo; valor: number }> {
  if (!(aporte > 0) || !temMeta(alvo)) return []
  const totalNovo = somaDasMetas(valores) + aporte
  const faltas = CLASSES
    .map((classe) => ({ classe, falta: Math.max(0, (alvo[classe] / 100) * totalNovo - valores[classe]) }))
    .filter((f) => f.falta > 0)
  const soma = faltas.reduce((s, f) => s + f.falta, 0)
  if (soma <= 0) return []

  const partes = faltas
    .map((f) => ({ classe: f.classe, valor: Math.round((f.falta / soma) * aporte * 100) / 100 }))
    .sort((a, b) => b.valor - a.valor)
  const resto = aporte - partes.reduce((s, p) => s + p.valor, 0)
  partes[0].valor = Math.round((partes[0].valor + resto) * 100) / 100
  return partes.filter((p) => p.valor > 0)
}
