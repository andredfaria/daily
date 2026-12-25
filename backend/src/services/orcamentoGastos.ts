/**
 * Quanto ainda dá para gastar: limite do mês e bloco do fim de semana. Parte
 * pura, usada pelo /gasto, pelo /resumo e pelo aviso de 80% do limite.
 */

/** A partir de quanto do limite sai o aviso "está chegando perto". */
export const LIMIAR_AVISO = 0.8

const centavos = (v: number): number => Math.round(v * 100) / 100

const paraUtc = (data: string): Date => {
  const [a, m, d] = data.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d))
}

const somarDias = (data: string, dias: number): string =>
  new Date(paraUtc(data).getTime() + dias * 86_400_000).toISOString().slice(0, 10)

export function ultimoDiaDoMes(hoje: string): string {
  const [a, m] = hoje.split('-').map(Number)
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10)
}

export interface SituacaoDoLimite {
  limite: number
  /** Negativo quando o limite estourou. */
  restante: number
  /** Dias até o fim do mês, contando hoje. */
  diasRestantes: number
  /** Quanto dá por dia até o fim do mês; 0 quando não resta nada. */
  porDia: number
}

export function situacaoDoLimite(total: number, limite: number, hoje: string): SituacaoDoLimite {
  const restante = centavos(limite - total)
  const diasRestantes = Number(ultimoDiaDoMes(hoje).slice(8)) - Number(hoje.slice(8)) + 1
  return {
    limite,
    restante,
    diasRestantes,
    // Arredonda para baixo: prometer um centavo a mais por dia estouraria o limite.
    porDia: restante > 0 ? Math.floor((restante * 100) / diasRestantes) / 100 : 0,
  }
}

/** Entre 80% e 100% do limite. Acima disso quem fala é o alerta de estouro. */
export function pertoDoLimite(total: number, limite: number): boolean {
  return limite > 0 && total >= limite * LIMIAR_AVISO && total <= limite
}

export interface BlocoFimDeSemana {
  inicio: string
  fim: string
  emAndamento: boolean
}

/**
 * Bloco semanal mais recente que já começou (0=domingo; pode virar a semana,
 * ex.: sexta a segunda). É a mesma regra do card "Fins de semana" da página de
 * Gastos: o último dia ainda conta como em andamento.
 */
export function blocoFimDeSemanaAtual(hoje: string, inicioDow: number, fimDow: number): BlocoFimDeSemana {
  const duracao = ((fimDow - inicioDow + 7) % 7) + 1
  const desdeOInicio = (paraUtc(hoje).getUTCDay() - inicioDow + 7) % 7
  const inicio = somarDias(hoje, -desdeOInicio)
  const fim = somarDias(inicio, duracao - 1)
  return { inicio, fim, emAndamento: hoje <= fim }
}
