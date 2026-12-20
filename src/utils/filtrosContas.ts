import type { RecurrenceType } from '../types'
import type { FiltroPagamento } from './pagamento'
import type { OrdemContas } from './ordemContas'

export type FiltroRecorrenciaContas = 'all' | RecurrenceType
export type FiltroAtivoContas = 'all' | 'active' | 'inactive'

export interface FiltrosContas {
  recurrenceFilter: FiltroRecorrenciaContas
  activeFilter: FiltroAtivoContas
  pagamentoFilter: FiltroPagamento
  categoryFilter: string
  ordem: OrdemContas
}

export const FILTROS_CONTAS_STORAGE_KEY = 'rotina_contas_lista_filtros'

export const FILTROS_CONTAS_PADRAO: FiltrosContas = {
  recurrenceFilter: 'all',
  activeFilter: 'active',
  // A tela sempre abre em "A pagar"; o filtro só muda durante a sessão.
  pagamentoFilter: 'pendente',
  categoryFilter: 'all',
  ordem: 'vencimento',
}

const RECORRENCIAS: RecurrenceType[] = [
  'monthly',
  'weekly',
  'once',
  'biweekly',
  'quarterly',
  'semiannual',
  'annual',
]
const ATIVOS: FiltroAtivoContas[] = ['all', 'active', 'inactive']
const ORDENS: OrdemContas[] = ['vencimento', 'cadastro']

/**
 * Normaliza o que veio do localStorage (JSON em texto ou objeto já lido).
 * Qualquer campo ausente ou inválido volta ao padrão, para uma preferência
 * antiga ou corrompida nunca quebrar a tela nem esconder contas por engano.
 */
export function lerFiltrosContas(bruto: unknown): FiltrosContas {
  let obj: unknown = bruto
  if (typeof bruto === 'string') {
    try {
      obj = JSON.parse(bruto)
    } catch {
      return { ...FILTROS_CONTAS_PADRAO }
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ...FILTROS_CONTAS_PADRAO }
  }
  const dados = obj as Record<string, unknown>
  const recorrencia = dados.recurrenceFilter
  const ativo = dados.activeFilter
  const ordem = dados.ordem
  const categoria = typeof dados.categoryFilter === 'string' ? dados.categoryFilter.trim() : ''

  return {
    recurrenceFilter:
      recorrencia === 'all' || RECORRENCIAS.includes(recorrencia as RecurrenceType)
        ? (recorrencia as FiltroRecorrenciaContas)
        : FILTROS_CONTAS_PADRAO.recurrenceFilter,
    activeFilter: ATIVOS.includes(ativo as FiltroAtivoContas)
      ? (ativo as FiltroAtivoContas)
      : FILTROS_CONTAS_PADRAO.activeFilter,
    // Ignora de propósito qualquer pagamentoFilter salvo (inclusive o antigo
    // "all"): ao abrir/recarregar a tela ela volta para "A pagar".
    pagamentoFilter: FILTROS_CONTAS_PADRAO.pagamentoFilter,
    categoryFilter: categoria || 'all',
    ordem: ORDENS.includes(ordem as OrdemContas)
      ? (ordem as OrdemContas)
      : FILTROS_CONTAS_PADRAO.ordem,
  }
}

export function carregarFiltrosContas(): FiltrosContas {
  if (typeof window === 'undefined') return { ...FILTROS_CONTAS_PADRAO }
  try {
    const bruto = window.localStorage.getItem(FILTROS_CONTAS_STORAGE_KEY)
    return bruto == null ? { ...FILTROS_CONTAS_PADRAO } : lerFiltrosContas(bruto)
  } catch {
    return { ...FILTROS_CONTAS_PADRAO }
  }
}

export function salvarFiltrosContas(filtros: FiltrosContas): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(FILTROS_CONTAS_STORAGE_KEY, JSON.stringify(filtros))
  } catch {
    // localStorage cheio ou bloqueado: o filtro continua valendo só nesta sessão.
  }
}
