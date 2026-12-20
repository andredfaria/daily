// Regras puras de recorrência das contas, compartilhadas entre o pagamento
// (billPayment), a geração de ocorrências e as migrações.

export type TipoRecorrencia =
  | 'monthly'
  | 'weekly'
  | 'once'
  | 'biweekly'
  | 'quarterly'
  | 'semiannual'
  | 'annual'

// Semanal e quinzenal podem ter várias ocorrências (e pagamentos) no mesmo mês.
// Todas as outras recorrências têm no máximo uma ocorrência paga por mês.
export function permiteVariasNoMes(recorrencia: string | null | undefined): boolean {
  return recorrencia === 'weekly' || recorrencia === 'biweekly'
}

// Mês YYYY-MM de uma data YYYY-MM-DD.
export function mesDaData(data: string): string {
  return String(data).slice(0, 7)
}

// Dia do vencimento dentro do mês, limitado ao último dia (ex.: 31 em fevereiro = 28).
export function diaDoMesNoMes(dia: number, mes: string): number {
  const [ano, m] = mes.split('-').map(Number)
  const ultimo = new Date(ano, m, 0).getDate()
  return Math.min(dia, ultimo)
}
