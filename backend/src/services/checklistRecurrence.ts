// Regras de recorrência do checklist. Módulo puro, sem banco nem rede, para os
// testes rodarem sem abrir o pool do MySQL — mesmo padrão de checklistInactivity.

export const DIAS_TODOS = [0, 1, 2, 3, 4, 5, 6]
export const DIAS_UTEIS = [1, 2, 3, 4, 5]

// Abaixo disso o WhatsApp não aceita enquete (2 a 12 opções).
export const MINIMO_ITENS_ENQUETE = 2

/**
 * Dia da semana em São Paulo (0=Dom, 6=Sáb).
 *
 * O container roda em UTC. Com `new Date().getDay()`, um checklist das 21h BRT
 * era avaliado já no dia seguinte em UTC, e as recorrências `weekdays` e
 * `custom` disparavam no dia errado.
 */
export function getDayOfWeekSaoPaulo(agora = new Date()): number {
  const dias: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'short',
  }).formatToParts(agora)
  return dias[parts.find((p) => p.type === 'weekday')?.value ?? 'Sun'] ?? 0
}

/**
 * JSON do MySQL chega como array (mysql2 já converte) ou como string, dependendo
 * da versão/coluna. Normaliza para uma lista de dias válidos (0..6), sem
 * repetição; `null`/inválido vira `null`.
 */
export function normalizarDias(dias: unknown): number[] | null {
  let lista: unknown = dias
  if (typeof lista === 'string') {
    if (!lista.trim()) return null
    try {
      lista = JSON.parse(lista)
    } catch {
      return null
    }
  }
  if (!Array.isArray(lista)) return null
  const validos = lista
    .map((d) => Number(d))
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
  return [...new Set(validos)].sort((a, b) => a - b)
}

export interface Recorrencia {
  recurrence_type?: string | null
  recurrence_days?: unknown
}

/**
 * Expande o tipo de recorrência nos dias da semana em que ele vale.
 * `daily` (e tipo desconhecido) vale todos os dias; `custom` sem dias válidos
 * cai no padrão de todos os dias, igual ao comportamento histórico.
 */
export function diasDaRecorrencia(tipo: string | null | undefined, dias: unknown): number[] {
  if (tipo === 'weekdays') return [...DIAS_UTEIS]
  if (tipo === 'custom') {
    const personalizados = normalizarDias(dias)
    return personalizados && personalizados.length ? personalizados : [...DIAS_TODOS]
  }
  return [...DIAS_TODOS]
}

/**
 * Dias efetivos de uma meta. `inherit` (padrão) segue os dias do checklist;
 * os demais modos valem por si, podendo inclusive estender para dias em que o
 * checklist não enviaria por padrão.
 */
export function diasEfetivosDoItem(item: Recorrencia, checklist: Recorrencia): number[] {
  const tipo = item.recurrence_type || 'inherit'
  if (tipo === 'inherit') return diasDaRecorrencia(checklist.recurrence_type, checklist.recurrence_days)
  return diasDaRecorrencia(tipo, item.recurrence_days)
}

export function itemAtivoNoDia(item: Recorrencia, checklist: Recorrencia, diaSemana: number): boolean {
  return diasEfetivosDoItem(item, checklist).includes(diaSemana)
}

/** Itens (com o texto preservado) que entram na enquete de um dia. */
export function itensAtivosNoDia<T extends { text: string }>(
  itens: Array<T & Recorrencia>,
  checklist: Recorrencia,
  diaSemana: number,
): Array<T & Recorrencia> {
  return itens.filter((item) => itemAtivoNoDia(item, checklist, diaSemana))
}

/** Dias da semana que têm pelo menos 2 metas ativas — os dias com enquete. */
export function diasComEnquete(itens: Recorrencia[], checklist: Recorrencia): number[] {
  const efetivos = itens.map((item) => new Set(diasEfetivosDoItem(item, checklist)))
  return DIAS_TODOS.filter(
    (dia) => efetivos.filter((dias) => dias.has(dia)).length >= MINIMO_ITENS_ENQUETE,
  )
}

// Aritmética em UTC só para navegar dias de uma string 'YYYY-MM-DD' — não
// representa hora nenhuma, então o fuso do processo não interfere.
export function somarDiasISO(dataISO: string, delta: number): string {
  const [ano, mes, dia] = dataISO.split('-').map(Number)
  const data = new Date(Date.UTC(ano, mes - 1, dia))
  data.setUTCDate(data.getUTCDate() + delta)
  return data.toISOString().slice(0, 10)
}

export function diaDaSemanaISO(dataISO: string): number {
  const [ano, mes, dia] = dataISO.split('-').map(Number)
  return new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay()
}

/**
 * Quantos dias no intervalo (inclusivo nas duas pontas) têm enquete, pela
 * configuração atual das metas. `desdeISO` limita o início (ex.: criação do
 * checklist), para não cobrar dias anteriores ao cadastro.
 */
export function contarDiasComEnqueteNoIntervalo(
  itens: Recorrencia[],
  checklist: Recorrencia,
  inicioISO: string,
  fimISO: string,
  desdeISO?: string | null,
): number {
  let inicio = inicioISO
  if (desdeISO && desdeISO > inicio) inicio = desdeISO
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio) || !/^\d{4}-\d{2}-\d{2}$/.test(fimISO)) return 0
  if (inicio > fimISO) return 0

  const dias = new Set(diasComEnquete(itens, checklist))
  let total = 0
  for (let data = inicio; data <= fimISO; data = somarDiasISO(data, 1)) {
    if (dias.has(diaDaSemanaISO(data))) total += 1
  }
  return total
}

export function contarDiasComEnqueteNaJanela(
  itens: Recorrencia[],
  checklist: Recorrencia,
  hojeISO: string,
  tamanhoDias: number,
  desdeISO?: string | null,
): number {
  if (tamanhoDias <= 0) return 0
  const inicio = somarDiasISO(hojeISO, -(tamanhoDias - 1))
  return contarDiasComEnqueteNoIntervalo(itens, checklist, inicio, hojeISO, desdeISO)
}

/**
 * Compatibilidade com o gate antigo do agendador: informa se um checklist
 * deveria enviar no dia. A decisão final agora é por item (`itensAtivosNoDia`),
 * mas a regra do checklist continua sendo o padrão das metas que o herdam.
 */
export function shouldSendToday(
  recurrenceType: string,
  recurrenceDays: number[] | null,
  dayOfWeek: number,
): boolean {
  if (recurrenceType === 'daily') return true
  if (recurrenceType === 'weekdays') return dayOfWeek >= 1 && dayOfWeek <= 5
  if (recurrenceType === 'custom' && recurrenceDays) return recurrenceDays.includes(dayOfWeek)
  return true
}
