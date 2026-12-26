import { addDays, format, parseISO } from 'date-fns'

/** Medidas do dia a dia (água, peso, sono): contas puras da tela. */
export interface Medida {
  id: string
  name: string
  unit: string
  /** 'sum' soma no dia (água); 'last' vale a última leitura (peso). */
  mode: 'sum' | 'last'
  goal: number | null
  /** Um valor por dia com registro, em ordem, nos últimos 90 dias. */
  series: Array<{ date: string; value: number }>
}

export interface PontoMedida {
  dia: string
  /** null = sem registro naquele dia. */
  valor: number | null
}

/**
 * Um ponto por dia, até hoje. Na soma, dia sem registro também fica vazio: não
 * anotar não quer dizer que a pessoa não bebeu água.
 */
export function pontosDaMedida(m: Pick<Medida, 'series'>, hoje: string, dias = 30): PontoMedida[] {
  const valores = new Map(m.series.map((p) => [p.date, p.value]))
  return Array.from({ length: dias }, (_, i) => {
    const dia = format(addDays(parseISO(hoje), i - dias + 1), 'yyyy-MM-dd')
    return { dia, valor: valores.get(dia) ?? null }
  })
}

export const formatMedida = (valor: number, unidade: string): string =>
  valor.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + (unidade ? ` ${unidade}` : '')

export interface SituacaoMedida {
  /** Valor em destaque: total de hoje na soma, última leitura no resto. */
  valor: number | null
  /** Dia do valor; na soma é sempre hoje. */
  dia: string | null
  /** Diferença para a leitura anterior (só no 'last'). */
  diferenca: number | null
  /** 0 a 100, só na soma com meta. */
  progresso: number | null
}

export function situacaoMedida(m: Medida, hoje: string): SituacaoMedida {
  const ultimo = m.series[m.series.length - 1]
  if (m.mode === 'sum') {
    const valor = ultimo?.date === hoje ? ultimo.value : 0
    return { valor, dia: hoje, diferenca: null, progresso: m.goal ? Math.min(100, Math.round((valor / m.goal) * 100)) : null }
  }
  const anterior = m.series[m.series.length - 2]
  return {
    valor: ultimo?.value ?? null,
    dia: ultimo?.date ?? null,
    diferenca: ultimo && anterior ? Math.round((ultimo.value - anterior.value) * 100) / 100 : null,
    progresso: null,
  }
}
