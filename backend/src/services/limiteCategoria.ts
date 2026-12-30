import { LIMIAR_AVISO } from './orcamentoGastos'
import { formatBRL } from './whatsappCommands'

/** Limite mensal por categoria de gasto. Parte pura; vale só para gastos, não para contas. */

export interface UsoDaCategoria {
  key: string
  nome: string
  total: number
  limite: number
}

export const pctUsado = (u: Pick<UsoDaCategoria, 'total' | 'limite'>): number => Math.round((u.total / u.limite) * 100)

/** "Alimentação: R$ 640,00 de R$ 800,00 (80%)". */
export function linhaDaCategoria(u: UsoDaCategoria): string {
  return `${u.nome}: ${formatBRL(u.total)} de ${formatBRL(u.limite)} (${pctUsado(u)}%)${u.total > u.limite ? ' ⚠️' : ''}`
}

/** Passou do limite, chegou a 80% ou nada a avisar. Exatamente 100% ainda é "perto". */
export function nivelDoAviso(u: Pick<UsoDaCategoria, 'total' | 'limite'>): 'estourou' | 'perto' | null {
  if (u.total > u.limite) return 'estourou'
  return u.total >= u.limite * LIMIAR_AVISO ? 'perto' : null
}

/** Uma mensagem só, mesmo com várias categorias no mesmo dia. */
export function textoAvisoCategorias(estouradas: UsoDaCategoria[], perto: UsoDaCategoria[]): string {
  const blocos: string[] = []
  if (estouradas.length) blocos.push(`*Passou do limite do mês:*\n${estouradas.map((u) => `• ${linhaDaCategoria(u)}`).join('\n')}`)
  if (perto.length) blocos.push(`*Perto do limite do mês:*\n${perto.map((u) => `• ${linhaDaCategoria(u)}`).join('\n')}`)
  return `🔔 *Limite por categoria*\n\n${blocos.join('\n\n')}`
}
