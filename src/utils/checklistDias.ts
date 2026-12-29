import type { ChecklistItemRecurrenceType, ChecklistRecurrenceType, GrupoDoDia } from '../types'
import { enumerar } from './format'

// Mesma regra do backend (`backend/src/services/checklistRecurrence.ts`), aqui
// para o editor conseguir mostrar a prévia da semana antes de salvar.
export const DIAS_TODOS = [0, 1, 2, 3, 4, 5, 6]
export const DIAS_UTEIS = [1, 2, 3, 4, 5]
export const MINIMO_ITENS_ENQUETE = 2
export const MINIMO_ITENS_ENVIO = 1

export type RecorrenciaTipo = ChecklistRecurrenceType | ChecklistItemRecurrenceType

export interface RecorrenciaConfig {
  recurrence_type?: RecorrenciaTipo | null
  recurrence_days?: number[] | null
}

export function normalizarDias(dias: number[] | null | undefined): number[] | null {
  if (!Array.isArray(dias)) return null
  const validos = dias
    .map((d) => Number(d))
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
  return [...new Set(validos)].sort((a, b) => a - b)
}

export function diasDaRecorrencia(tipo: RecorrenciaTipo | null | undefined, dias: number[] | null | undefined): number[] {
  if (tipo === 'weekdays') return [...DIAS_UTEIS]
  if (tipo === 'custom') {
    const personalizados = normalizarDias(dias)
    return personalizados && personalizados.length ? personalizados : [...DIAS_TODOS]
  }
  return [...DIAS_TODOS]
}

export function diasEfetivosDoItem(item: RecorrenciaConfig, checklist: RecorrenciaConfig): number[] {
  const tipo = item.recurrence_type || 'inherit'
  if (tipo === 'inherit') return diasDaRecorrencia(checklist.recurrence_type, checklist.recurrence_days)
  return diasDaRecorrencia(tipo, item.recurrence_days)
}

export function itensAtivosNoDia<T extends RecorrenciaConfig>(
  itens: T[],
  checklist: RecorrenciaConfig,
  diaSemana: number,
): T[] {
  return itens.filter((item) => diasEfetivosDoItem(item, checklist).includes(diaSemana))
}

function diasComMinimoAtivo(itens: RecorrenciaConfig[], checklist: RecorrenciaConfig, minimo: number): number[] {
  const efetivos = itens.map((item) => new Set(diasEfetivosDoItem(item, checklist)))
  return DIAS_TODOS.filter(
    (dia) => efetivos.filter((dias) => dias.has(dia)).length >= minimo,
  )
}

export function diasComEnquete(itens: RecorrenciaConfig[], checklist: RecorrenciaConfig): number[] {
  return diasComMinimoAtivo(itens, checklist, MINIMO_ITENS_ENQUETE)
}

/** Dias com pelo menos 1 meta ativa — os dias que recebem enquete ou mensagem. */
export function diasComEnvio(itens: RecorrenciaConfig[], checklist: RecorrenciaConfig): number[] {
  return diasComMinimoAtivo(itens, checklist, MINIMO_ITENS_ENVIO)
}

const NOMES_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

function mesmoConjunto(dias: number[], esperado: number[]): boolean {
  return dias.length === esperado.length && esperado.every((d) => dias.includes(d))
}

/** 'Todos os dias', 'Dias úteis', 'Fim de semana' ou 'Seg, Qua, Sex'. */
export function rotuloDias(dias: number[]): string {
  const ordenados = normalizarDias(dias) ?? []
  if (ordenados.length === 0) return 'Nenhum dia'
  if (mesmoConjunto(ordenados, DIAS_TODOS)) return 'Todos os dias'
  if (mesmoConjunto(ordenados, DIAS_UTEIS)) return 'Dias úteis'
  if (mesmoConjunto(ordenados, [0, 6])) return 'Fim de semana'
  return ordenados.map((d) => NOMES_CURTOS[d]).join(', ')
}

/** Rótulo do modo escolhido no editor (sem expandir o padrão do checklist). */
export function rotuloModoDoItem(item: RecorrenciaConfig): string {
  const tipo = item.recurrence_type || 'inherit'
  if (tipo === 'inherit') return 'Padrão do checklist'
  if (tipo === 'daily') return 'Todos os dias'
  if (tipo === 'weekdays') return 'Dias úteis'
  const dias = normalizarDias(item.recurrence_days) ?? []
  if (dias.length === 1) return `1x por semana · ${NOMES_CURTOS[dias[0]]}`
  return rotuloDias(dias)
}

/** Rótulo do card: nos itens que herdam, mostra o padrão efetivo. */
export function rotuloEfetivoDoItem(item: RecorrenciaConfig, checklist: RecorrenciaConfig): string {
  const tipo = item.recurrence_type || 'inherit'
  if (tipo === 'inherit') return `Padrão · ${rotuloDias(diasEfetivosDoItem(item, checklist))}`
  return rotuloDias(diasEfetivosDoItem(item, checklist))
}

// --- Horário próprio por meta ---

export interface ItemComHorario extends RecorrenciaConfig {
  send_hour?: number | null
}

/** 8 → "08h". */
export const horaCurta = (hora: number): string => `${String(hora).padStart(2, '0')}h`

/** Quantas metas saem em cada horário de um dia da semana. */
export function enviosDoDia(itens: ItemComHorario[], checklist: RecorrenciaConfig, horaPadrao: number, dia: number): Array<{ hora: number; qtd: number }> {
  const porHora = new Map<number, number>()
  for (const item of itensAtivosNoDia(itens, checklist, dia)) {
    const hora = item.send_hour ?? horaPadrao
    porHora.set(hora, (porHora.get(hora) ?? 0) + 1)
  }
  return [...porHora.entries()].sort(([a], [b]) => a - b).map(([hora, qtd]) => ({ hora, qtd }))
}

/** "08h", "08h e 20h": todo horário em que o checklist manda alguma coisa. */
export const rotuloHorarios = (itens: ItemComHorario[], horaPadrao: number): string =>
  enumerar([...new Set(itens.length > 0 ? itens.map((i) => i.send_hour ?? horaPadrao) : [horaPadrao])].sort((a, b) => a - b).map(horaCurta))

/** "às 08h com 3 metas e às 20h com 1 meta". */
export const descreverEnvios = (grupos: GrupoDoDia[]): string =>
  enumerar(grupos.map((g) => `às ${horaCurta(g.hora)} com ${g.itens.length} ${g.itens.length === 1 ? 'meta' : 'metas'}`))
