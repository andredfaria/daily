import { centavos, diaNoMes, somarMeses, ultimoDiaDoMes } from './datas'

/** Receitas e saldo do mês: parte pura. */

export type TipoReceita = 'once' | 'monthly'

export interface Receita {
  id: string
  name: string
  amount: number
  kind: TipoReceita
  /** once: o dia do recebimento. monthly: o primeiro; o dia do mês se repete. */
  received_on: string
  /** Só mensal: último dia do último mês em que vale. null = continua. */
  ended_on: string | null
}

export interface ReceitaDoMes extends Receita {
  /** Dia em que cai no mês pedido. */
  data: string
}

/** Dia em que a receita cai no mês; null quando não vale nele. */
export function dataNoMes(r: Pick<Receita, 'kind' | 'received_on' | 'ended_on'>, mes: string): string | null {
  if (r.kind === 'once') return r.received_on.slice(0, 7) === mes ? r.received_on : null
  if (mes < r.received_on.slice(0, 7)) return null
  if (r.ended_on && mes > r.ended_on.slice(0, 7)) return null
  return diaNoMes(mes, Number(r.received_on.slice(8, 10)))
}

export function receitasDoMes(receitas: Receita[], mes: string): ReceitaDoMes[] {
  return receitas
    .flatMap((r) => {
      const data = dataNoMes(r, mes)
      return data ? [{ ...r, data }] : []
    })
    .sort((a, b) => a.data.localeCompare(b.data) || a.name.localeCompare(b.name, 'pt-BR'))
}

/**
 * Mensal que já valeu antes do mês aberto não é reescrita: aumento de salário em
 * dezembro não muda novembro. A antiga termina no mês anterior e uma nova começa.
 */
export function deveSeparar(r: Pick<Receita, 'kind' | 'received_on'>, mes: string): boolean {
  return r.kind === 'monthly' && r.received_on.slice(0, 7) < mes
}

/** Último dia do mês anterior: onde a versão antiga da mensal termina. */
export const fimAntesDe = (mes: string): string => ultimoDiaDoMes(somarMeses(mes, -1))

export interface Saldo {
  mes: string
  receitas: { total: number; recebido: number; itens: ReceitaDoMes[] }
  contas: { total: number; pago: number; aberto: number }
  gastos: number
  /** Depósitos menos retiradas nas metas de economia, dentro do mês. Não entra no saldo. */
  guardado: number
  /** Receitas menos contas (pagas e em aberto) menos gastos. */
  saldo: number
}

export function montarSaldo(d: {
  mes: string
  hoje: string
  receitas: Receita[]
  contas: { pago: number; aberto: number }
  gastos: number
  guardado: number
}): Saldo {
  const itens = receitasDoMes(d.receitas, d.mes)
  const total = itens.reduce((s, r) => s + r.amount, 0)
  const recebido = itens.filter((r) => r.data <= d.hoje).reduce((s, r) => s + r.amount, 0)
  const contas = d.contas.pago + d.contas.aberto
  return {
    mes: d.mes,
    receitas: { total: centavos(total), recebido: centavos(recebido), itens },
    contas: { total: centavos(contas), pago: centavos(d.contas.pago), aberto: centavos(d.contas.aberto) },
    gastos: centavos(d.gastos),
    guardado: centavos(d.guardado),
    saldo: centavos(total - contas - d.gastos),
  }
}
