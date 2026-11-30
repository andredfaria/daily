/**
 * Conta parcelada (`bills.installments`): repete N vezes e se desativa sozinha.
 * Funções puras; o banco fica em occurrenceGenerator.ts.
 */

export const PARCELAS_MIN = 2
export const PARCELAS_MAX = 60

// Sem marcar pagamento a conta nunca fecharia por "tudo pago"; depois desse
// prazo do último vencimento ela é encerrada de qualquer jeito. A folga mantém
// a última parcela atrasada visível em aberto por um mês.
export const DIAS_PARA_ENCERRAR_SEM_PAGAMENTO = 30

/**
 * Quais das datas novas entram, respeitando o total de parcelas.
 * `novas` já vem sem as datas que a conta tem; `existentes` é quantas ela tem.
 * Parcela não nasce no passado: o gerador mensal parte do mês corrente mesmo
 * com o dia já passado, o que numa compra de hoje criaria uma parcela vencida.
 */
export function limitarParcelas(
  novas: string[], total: number | null | undefined, existentes: number, hoje: string,
): string[] {
  if (total == null) return novas
  const restantes = Math.max(0, total - existentes)
  return novas.filter((d) => d >= hoje).sort().slice(0, restantes)
}

export interface SituacaoParcelas {
  total: number
  geradas: number
  pagas: number
  ultimoVencimento: string | null
}

function somarDias(data: string, dias: number): string {
  const d = new Date(`${data}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

/**
 * Parcelamento terminou: todas as parcelas existem e estão pagas, ou o último
 * vencimento passou há mais de DIAS_PARA_ENCERRAR_SEM_PAGAMENTO dias.
 */
export function parcelamentoEncerrado(s: SituacaoParcelas, hoje: string): boolean {
  if (s.geradas < s.total || !s.ultimoVencimento) return false
  if (s.pagas >= s.geradas) return true
  return somarDias(s.ultimoVencimento, DIAS_PARA_ENCERRAR_SEM_PAGAMENTO) < hoje
}
