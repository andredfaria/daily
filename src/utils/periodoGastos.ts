// Filtro "de … até" da página de Gastos: validação, atalhos e resumo do período.

export interface Periodo {
  /** YYYY-MM-DD */
  inicio: string
  /** YYYY-MM-DD, inclusive */
  fim: string
}

export interface ResumoPeriodo {
  total: number
  quantidade: number
  /** Dias do período até hoje (dia futuro não entra na média). */
  diasDecorridos: number
  diasComGasto: number
  mediaPorDia: number
  maiorDia: { dia: string; total: number } | null
}

/** Mesmo teto do backend (GET /api/expenses?from&to). */
export const MAX_DIAS_PERIODO = 366

const centavos = (v: number) => Math.round(v * 100) / 100

export const somarDias = (dia: string, n: number): string => {
  const [a, m, d] = dia.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10)
}

export const diasEntre = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)

const dataValida = (v: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const [a, m, d] = v.split('-').map(Number)
  const dt = new Date(Date.UTC(a, m - 1, d))
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/** null quando vale; senão, a mensagem para mostrar. */
export function validarPeriodo(inicio: string, fim: string): string | null {
  if (!dataValida(inicio) || !dataValida(fim)) return 'Informe as duas datas.'
  if (fim < inicio) return 'O fim não pode ser antes do início.'
  if (diasEntre(inicio, fim) + 1 > MAX_DIAS_PERIODO) return `Período de no máximo ${MAX_DIAS_PERIODO} dias.`
  return null
}

/** Atalhos do filtro, todos terminando hoje. "Esta semana" começa na segunda. */
export function atalhosPeriodo(hoje: string): Array<Periodo & { rotulo: string }> {
  const [a, m, d] = hoje.split('-').map(Number)
  const dow = new Date(Date.UTC(a, m - 1, d)).getUTCDay()
  const segunda = somarDias(hoje, -((dow + 6) % 7))
  return [
    { rotulo: 'Esta semana', inicio: segunda, fim: hoje },
    { rotulo: 'Últimos 7 dias', inicio: somarDias(hoje, -6), fim: hoje },
    { rotulo: 'Últimos 15 dias', inicio: somarDias(hoje, -14), fim: hoje },
    { rotulo: 'Últimos 30 dias', inicio: somarDias(hoje, -29), fim: hoje },
  ]
}

/** Soma só o que cai dentro do período (a lista pode vir com sobra). */
export function resumoPeriodo(
  gastos: Array<{ spent_on: string; amount: number }>,
  periodo: Periodo,
  hoje: string,
): ResumoPeriodo {
  const porDia = new Map<string, number>()
  let total = 0
  let quantidade = 0
  for (const g of gastos) {
    if (g.spent_on < periodo.inicio || g.spent_on > periodo.fim) continue
    porDia.set(g.spent_on, (porDia.get(g.spent_on) ?? 0) + g.amount)
    total += g.amount
    quantidade += 1
  }
  const ultimo = periodo.fim < hoje ? periodo.fim : hoje
  const diasDecorridos = ultimo < periodo.inicio ? 0 : diasEntre(periodo.inicio, ultimo) + 1
  let maiorDia: ResumoPeriodo['maiorDia'] = null
  for (const [dia, t] of porDia) {
    if (!maiorDia || t > maiorDia.total) maiorDia = { dia, total: centavos(t) }
  }
  return {
    total: centavos(total),
    quantidade,
    diasDecorridos,
    diasComGasto: porDia.size,
    mediaPorDia: diasDecorridos > 0 ? centavos(total / diasDecorridos) : 0,
    maiorDia,
  }
}
