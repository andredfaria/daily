import { diaDaSemana, formatarDia, hojeLocal, somarDias } from './datas'
import type { LembreteLivre, RepeticaoLembrete } from '../types'

/** Como a repetição aparece no formulário. */
export type ModoRepeticao = 'uma_vez' | 'todo_dia' | 'semana' | 'mes'

export const modoDaRepeticao = (r: RepeticaoLembrete): ModoRepeticao =>
  r.tipo === 'once' ? 'uma_vez' : r.tipo === 'monthly' ? 'mes' : r.dias.length === 7 ? 'todo_dia' : 'semana'

/** "hoje às 18:00", "amanhã às 09:00", "sexta, 08/01 às 09:00". */
export function quandoSai(l: Pick<LembreteLivre, 'data' | 'hora'>, hoje: string = hojeLocal()): string {
  if (l.data === hoje) return `hoje às ${l.hora}`
  if (l.data === somarDias(hoje, 1)) return `amanhã às ${l.hora}`
  const ano = l.data.slice(0, 4) === hoje.slice(0, 4) ? '' : `/${l.data.slice(0, 4)}`
  return `${diaDaSemana(l.data)}, ${formatarDia(l.data)}${ano} às ${l.hora}`
}
