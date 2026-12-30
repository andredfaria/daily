/** Textos do Planejamento: variação de conta, meta de economia e assinaturas. */
import type { Assinatura, MetaEconomia, OrcamentoCategoria, VariacaoDaConta } from '../types'
import { formatBRL, formatDate } from './format'

export const textoVariacao = (v: VariacaoDaConta): string =>
  `${Math.abs(v.pct)}% ${v.pct > 0 ? 'acima' : 'abaixo'} da média dos últimos ${v.pagamentos} pagamentos (${formatBRL(v.media)})`

/** Nível do limite de categoria, igual ao do aviso no WhatsApp: 80% e 100%. */
export const corDoOrcamento = (pct: number): 'primary' | 'warning' | 'error' =>
  pct >= 100 ? 'error' : pct >= 80 ? 'warning' : 'primary'

export const textoOrcamento = (o: OrcamentoCategoria): string =>
  o.restante < 0
    ? `${formatBRL(-o.restante)} acima do limite`
    : o.restante === 0 ? 'Limite atingido' : `${formatBRL(o.restante)} restantes`

export const textoDaMeta = (m: MetaEconomia): string => {
  if (m.concluida) return 'Meta alcançada'
  const falta = `Faltam ${formatBRL(m.falta)}`
  if (!m.target_date) return falta
  if (m.atrasada) return `${falta} · a data era ${formatDate(m.target_date)}`
  const prazo = `até ${formatDate(m.target_date)}`
  // No último mês "por mês" não diz nada: é o que falta.
  return m.mesesRestantes === 1 ? `${falta} ${prazo}, neste mês` : `${falta} ${prazo} · ${formatBRL(m.porMes ?? 0)} por mês`
}

const PERIODICIDADES: Record<Assinatura['periodicidade'], string> = {
  semanal: 'por semana', quinzenal: 'a cada 15 dias', mensal: 'por mês',
  trimestral: 'por trimestre', semestral: 'por semestre', anual: 'por ano',
}

export const rotuloAssinatura = (a: Assinatura): string => `${formatBRL(a.valor)} ${PERIODICIDADES[a.periodicidade]}`
