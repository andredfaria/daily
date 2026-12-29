/**
 * Valor de títulos de renda fixa pela curva contratada. As taxas do CDI e da
 * Selic vêm prontas por dia útil, então a própria série do CDI serve de
 * calendário de dias úteis (já sem os feriados).
 */
import type { TaxaDiaria } from './benchmarkMath'
import { centavos, diaDaSemana, somarDias, somarMeses } from './datas'

export type Indexador = 'cdi' | 'selic' | 'ipca' | 'pre'

export interface Titulo {
  /** Valor aplicado. */
  principal: number
  indexador: Indexador
  /** No CDI, o percentual (110 = 110% do CDI). Nos outros, a taxa ao ano somada ao índice. */
  taxa: number
  inicio: string
  vencimento: string | null
  isento: boolean
}

export interface Series {
  cdi: TaxaDiaria[] | null
  selic: TaxaDiaria[] | null
  /** Variação mensal; `date` é o primeiro dia do mês. */
  ipca: TaxaDiaria[] | null
}

const DIAS_UTEIS_NO_ANO = 252

/** Dias da semana (segunda a sexta) de `de`, inclusive, até `ate`, exclusive. */
function diasDeSemana(de: string, ate: string): number {
  let n = 0
  for (let d = de; d < ate; d = somarDias(d, 1)) {
    const s = diaDaSemana(d)
    if (s >= 1 && s <= 5) n++
  }
  return n
}

/** Dias úteis de `de` até `ate`: pela série do CDI e, onde ela não chega, pelos dias de semana. */
export function diasUteis(de: string, ate: string, cdi: TaxaDiaria[] | null): number {
  if (ate <= de) return 0
  if (!cdi || cdi.length === 0 || cdi[0].date > de) return diasDeSemana(de, ate)
  const ultimo = cdi[cdi.length - 1].date
  const pelaSerie = cdi.filter((t) => t.date >= de && t.date < ate).length
  const depois = somarDias(ultimo, 1)
  return pelaSerie + (depois < ate ? diasDeSemana(depois > de ? depois : de, ate) : 0)
}

function fatorDiario(serie: TaxaDiaria[], de: string, ate: string, percentual = 100): number {
  let fator = 1
  for (const t of serie) if (t.date >= de && t.date < ate) fator *= 1 + (t.pct / 100) * (percentual / 100)
  return fator
}

/**
 * IPCA acumulado, proporcional aos dias de semana de cada mês. Mês ainda não
 * publicado repete o último conhecido, como os bancos projetam.
 */
function fatorIpca(ipca: TaxaDiaria[], de: string, ate: string): number {
  const porMes = new Map(ipca.map((t) => [t.date.slice(0, 7), t.pct]))
  let fator = 1
  let ultima = [...ipca].reverse().find((t) => t.date.slice(0, 7) <= de.slice(0, 7))?.pct ?? 0
  for (let mes = de.slice(0, 7); `${mes}-01` < ate; mes = somarMeses(mes, 1)) {
    const inicioMes = `${mes}-01`
    const fimMes = `${somarMeses(mes, 1)}-01`
    ultima = porMes.get(mes) ?? ultima
    const dentro = diasDeSemana(de > inicioMes ? de : inicioMes, ate < fimMes ? ate : fimMes)
    fator *= Math.pow(1 + ultima / 100, dentro / diasDeSemana(inicioMes, fimMes))
  }
  return fator
}

/** Valor bruto em `data`; null quando falta a série do índice. Para no vencimento. */
export function valorBruto(t: Titulo, data: string, series: Series): number | null {
  const ate = t.vencimento && t.vencimento < data ? t.vencimento : data
  if (ate <= t.inicio) return centavos(t.principal)

  const taxaAoAno = () => Math.pow(1 + t.taxa / 100, diasUteis(t.inicio, ate, series.cdi) / DIAS_UTEIS_NO_ANO)
  switch (t.indexador) {
    case 'cdi': return series.cdi?.length ? centavos(t.principal * fatorDiario(series.cdi, t.inicio, ate, t.taxa)) : null
    case 'selic': return series.selic?.length ? centavos(t.principal * fatorDiario(series.selic, t.inicio, ate) * taxaAoAno()) : null
    case 'ipca': return series.ipca?.length ? centavos(t.principal * fatorIpca(series.ipca, t.inicio, ate) * taxaAoAno()) : null
    case 'pre': return centavos(t.principal * taxaAoAno())
  }
}

export const diasCorridos = (de: string, ate: string): number =>
  Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000)

/** Tabela regressiva do IR sobre o rendimento, em %. */
export function aliquotaIr(dias: number): number {
  if (dias <= 180) return 22.5
  if (dias <= 360) return 20
  if (dias <= 720) return 17.5
  return 15
}

// Parte do rendimento que o IOF leva em resgate com 1, 2, … 29 dias; do 30º em diante, zero.
const IOF = [96, 93, 90, 86, 83, 80, 76, 73, 70, 66, 63, 60, 56, 53, 50, 46, 43, 40, 36, 33, 30, 26, 23, 20, 16, 13, 10, 6, 3]
export const aliquotaIof = (dias: number): number => (dias < 1 ? 0 : IOF[dias - 1] ?? 0)

export interface Resgate {
  bruto: number
  rendimento: number
  /** Alíquota de IR do prazo; 0 no isento. */
  aliquota: number
  iof: number
  ir: number
  liquido: number
}

/** Quanto sobra se `bruto` for resgatado em `data`. O IR incide depois do IOF. */
export function calcularResgate(principal: number, bruto: number, inicio: string, data: string, isento: boolean): Resgate {
  const rendimento = centavos(bruto - principal)
  const dias = diasCorridos(inicio, data)
  const tributavel = isento ? 0 : Math.max(0, rendimento)
  const iof = centavos(tributavel * (aliquotaIof(dias) / 100))
  const aliquota = isento ? 0 : aliquotaIr(dias)
  const ir = centavos((tributavel - iof) * (aliquota / 100))
  return { bruto: centavos(bruto), rendimento, aliquota, iof, ir, liquido: centavos(bruto - iof - ir) }
}
