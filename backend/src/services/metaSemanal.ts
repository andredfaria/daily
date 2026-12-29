import { diaDaSemana, somarDias } from './datas'

/** Meta por semana de um item do checklist ("academia, 3x"). Semana de domingo a sábado, como no heatmap. */

export interface MarcasDoDia {
  data: string
  marcados: string[]
}

export interface ProgressoSemanal {
  /** Dias marcados na semana de `hoje`. */
  feitos: number
  /** Semanas seguidas com a meta batida; a atual só entra depois de bater. */
  semanasSeguidas: number
}

const inicioDaSemana = (data: string): string => somarDias(data, -diaDaSemana(data))

export function progressoSemanal(texto: string, meta: number, dias: MarcasDoDia[], hoje: string): ProgressoSemanal {
  const porSemana = new Map<string, number>()
  for (const d of dias) {
    if (!d.marcados.includes(texto)) continue
    const semana = inicioDaSemana(d.data)
    porSemana.set(semana, (porSemana.get(semana) ?? 0) + 1)
  }
  const atual = inicioDaSemana(hoje)
  const feitos = porSemana.get(atual) ?? 0
  let semanasSeguidas = feitos >= meta ? 1 : 0
  // A semana em andamento ainda não bater não quebra a sequência das anteriores.
  for (let s = somarDias(atual, -7); (porSemana.get(s) ?? 0) >= meta; s = somarDias(s, -7)) semanasSeguidas++
  return { feitos, semanasSeguidas }
}
