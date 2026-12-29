/** Contas de calendário em texto (AAAA-MM e AAAA-MM-DD), sem fuso. */

export const doisDigitos = (n: number): string => String(n).padStart(2, '0')

export function ultimoDiaDoMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  return `${mes}-${doisDigitos(new Date(Date.UTC(a, m, 0)).getUTCDate())}`
}

export function somarMeses(mes: string, n: number): string {
  const [a, m] = mes.split('-').map(Number)
  const d = new Date(Date.UTC(a, m - 1 + n, 1))
  return `${d.getUTCFullYear()}-${doisDigitos(d.getUTCMonth() + 1)}`
}

/** Dia `dia` no mês, recuado para o último dia quando ele não existe (31 em abril = 30). */
export function diaNoMes(mes: string, dia: number): string {
  return `${mes}-${doisDigitos(Math.min(dia, Number(ultimoDiaDoMes(mes).slice(8))))}`
}

/** Quantos meses de `de` até `ate` (AAAA-MM); negativo se `ate` vem antes. */
export function mesesEntre(de: string, ate: string): number {
  const [a1, m1] = de.split('-').map(Number)
  const [a2, m2] = ate.split('-').map(Number)
  return (a2 - a1) * 12 + (m2 - m1)
}

export function somarDias(data: string, dias: number): string {
  const [a, m, d] = data.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10)
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** 'YYYY-MM' (ou a data inteira) → "novembro". */
export const nomeDoMes = (mes: string): string => MESES[Number(mes.slice(5, 7)) - 1]

/** "novembro"; com o ano quando não é o de `hoje`: "dezembro de 2025". */
export const mesPorExtenso = (mes: string, hoje: string): string =>
  nomeDoMes(mes) + (mes.slice(0, 4) === hoje.slice(0, 4) ? '' : ` de ${mes.slice(0, 4)}`)

/** "2026-12-05" → "05/12". */
export const ddmm = (data: string): string => `${data.slice(8, 10)}/${data.slice(5, 7)}`

export const centavos = (v: number): number => Math.round(v * 100) / 100

/** Dia da semana de uma data, 0 = domingo. */
export const diaDaSemana = (data: string): number => new Date(`${data}T00:00:00Z`).getUTCDay()

/** Instante em que o relógio de São Paulo marca este dia e hora (HH:MM). Sem horário de verão desde 2019. */
export const instanteSP = (data: string, hora: string): Date => new Date(`${data}T${hora}:00-03:00`)

/** Dia e hora (HH:MM) que o relógio de São Paulo marca neste instante. */
export function relogioSP(instante: Date): { data: string; hora: string } {
  const local = new Date(instante.getTime() - 3 * 3_600_000).toISOString()
  return { data: local.slice(0, 10), hora: local.slice(11, 16) }
}

/**
 * Hoje em São Paulo, à meia-noite do fuso do servidor: para conta de calendário
 * com getMonth e setDate. Com `new Date()`, depois das 21h já seria amanhã.
 */
export function hojeSP(agora = new Date()): Date {
  const [a, m, d] = relogioSP(agora).data.split('-').map(Number)
  return new Date(a, m - 1, d)
}
