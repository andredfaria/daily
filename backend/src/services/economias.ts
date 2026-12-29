import { centavos, mesesEntre } from './datas'

/** Meta de economia: parte pura do progresso. */

export interface ProgressoMeta {
  pct: number
  falta: number
  concluida: boolean
  /** Passou da data sem completar. */
  atrasada: boolean
  /** Meses para guardar até a data, contando o corrente. null sem data ou fora do prazo. */
  mesesRestantes: number | null
  /** Quanto guardar por mês para chegar na data. */
  porMes: number | null
}

export function progressoDaMeta(alvo: number, data: string | null, guardado: number, hoje: string): ProgressoMeta {
  const falta = centavos(Math.max(0, alvo - guardado))
  const concluida = falta === 0
  const pct = Math.max(0, Math.min(100, Math.floor((guardado / alvo) * 100 + 1e-9)))
  const atrasada = !concluida && data !== null && data < hoje
  if (concluida || data === null || atrasada) {
    return { pct, falta, concluida, atrasada, mesesRestantes: null, porMes: null }
  }
  const mesesRestantes = mesesEntre(hoje.slice(0, 7), data.slice(0, 7)) + 1
  // Para cima: arredondar para baixo deixaria faltando centavos na última parcela.
  return { pct, falta, concluida, atrasada, mesesRestantes, porMes: Math.ceil((falta / mesesRestantes) * 100) / 100 }
}
