import { differenceInCalendarDays, format, isToday, isTomorrow, isPast, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'

export const formatBRL = (value: number): string =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)

/** Preço de uma unidade: cripto barata precisa das casas que o dinheiro corta. */
export const formatPreco = (value: number): string =>
  new Intl.NumberFormat('pt-BR', {
    style: 'currency', currency: 'BRL', maximumFractionDigits: value > 0 && value < 1 ? 8 : 2,
  }).format(value)

/** "100", "0,005". */
export const formatQuantidade = (value: number): string => value.toLocaleString('pt-BR', { maximumFractionDigits: 8 })

/** Valor com sinal: "+R$ 10,00", "−R$ 10,00". */
export const formatComSinal = (value: number): string =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatBRL(Math.abs(value))}`

/** "+1,25%", "−0,40%". */
export const formatPctComSinal = (value: number): string =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(2).replace('.', ',')}%`

/** "Rafa", "Rafa e Bia", "Rafa, Bia e Duda". */
export const enumerar = (partes: string[]): string =>
  partes.length <= 1 ? partes.join('') : `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}`

export const formatDate = (date: string | Date, pattern = 'dd/MM/yyyy'): string => {
  const d = typeof date === 'string' ? parseISO(date) : date
  return format(d, pattern, { locale: ptBR })
}

export const formatDateFull = (date: string | Date): string => {
  const d = typeof date === 'string' ? parseISO(date) : date
  return format(d, "d 'de' MMMM 'de' yyyy", { locale: ptBR })
}

export const formatMonthYear = (date: string | Date): string => {
  const d = typeof date === 'string' ? parseISO(date) : date
  return format(d, 'MMMM yyyy', { locale: ptBR })
}

export const formatRelativeDate = (
  date: string | Date,
): { label: string; color: string } => {
  const d = typeof date === 'string' ? parseISO(date) : date

  if (isToday(d)) return { label: 'Hoje', color: 'text-error' }
  if (isTomorrow(d)) return { label: 'Amanhã', color: 'text-primary' }
  if (isPast(d)) return { label: 'Atrasado', color: 'text-error' }

  return { label: `Em ${differenceInCalendarDays(d, new Date())} dias`, color: 'text-on-surface-variant' }
}

export const getBillIcon = (name: string): string => {
  const lower = name.toLowerCase()
  if (/home|aluguel|condomínio|condo/.test(lower)) return 'home'
  if (/energia|luz|enel|cpfl|cemig|coelba/.test(lower)) return 'bolt'
  if (/internet|fibra|vivo|tim|claro|oi|banda/.test(lower)) return 'wifi'
  if (/academia|gym|smartfit|fitness/.test(lower)) return 'fitness_center'
  if (/cartão|card|credit|nubank|itaú|bradesco/.test(lower)) return 'credit_card'
  if (/água|water|sabesp|saneago/.test(lower)) return 'water_drop'
  if (/gás|gas|comgás/.test(lower)) return 'local_fire_department'
  if (/seguro|insurance/.test(lower)) return 'shield'
  if (/streaming|netflix|spotify|youtube|disney|hbo|prime/.test(lower)) return 'play_circle'
  if (/telefone|phone|celular|móvel/.test(lower)) return 'phone'
  if (/escola|faculdade|universidade|mensalidade/.test(lower)) return 'school'
  if (/saúde|plano|health|médico/.test(lower)) return 'medical_services'
  if (/transporte|uber|99|ifood/.test(lower)) return 'directions_car'
  return 'receipt_long'
}

export const getRecurrenceLabel = (type: string, day?: number, weekday?: number): string => {
  if (type === 'monthly') return day ? `Todo dia ${day}` : 'Mensal'
  if (type === 'weekly') {
    const days = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
    return weekday !== undefined ? `Toda ${days[weekday]}` : 'Semanal'
  }
  if (type === 'biweekly') return 'Quinzenal'
  if (type === 'quarterly') return day ? `Trimestral (dia ${day})` : 'Trimestral'
  if (type === 'semiannual') return day ? `Semestral (dia ${day})` : 'Semestral'
  if (type === 'annual') return day ? `Anual (dia ${day})` : 'Anual'
  return 'Avulso'
}

export const getRecurrenceBadgeColor = (type: string): string => {
  if (type === 'monthly') return 'bg-primary/20 text-primary'
  if (type === 'weekly') return 'bg-secondary-container text-on-secondary-container'
  if (type === 'biweekly') return 'bg-secondary-container text-on-secondary-container'
  if (type === 'quarterly') return 'bg-tertiary/20 text-tertiary'
  if (type === 'semiannual') return 'bg-tertiary/20 text-tertiary'
  if (type === 'annual') return 'bg-tertiary/20 text-tertiary'
  return 'bg-surface-variant text-on-surface-variant'
}

export const getRecurrenceShortLabel = (type: string): string => {
  if (type === 'monthly') return 'MENSAL'
  if (type === 'weekly') return 'SEMANAL'
  if (type === 'biweekly') return 'QUINZENAL'
  if (type === 'quarterly') return 'TRIMESTRAL'
  if (type === 'semiannual') return 'SEMESTRAL'
  if (type === 'annual') return 'ANUAL'
  return 'AVULSO'
}
