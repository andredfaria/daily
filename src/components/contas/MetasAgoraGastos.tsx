import React from 'react'
import { Link } from 'react-router-dom'
import { formatBRL, formatDate } from '../../utils/format'
import type { ResumoRecentes } from '../../utils/gastosFimDeSemana'
import { situacaoMeta, type MetaPeriodo } from '../../utils/metasPeriodo'
import { textoOrcamento } from '../../utils/planejamento'
import type { OrcamentoCategoria } from '../../types'

interface Props {
  /** Meta semanal (fim de semana); null quando desligada. */
  metaSemanal: number | null
  recentes: ResumoRecentes | null
  fimDow: number
  /** Limite do mês corrente; null quando não definido ou outro mês aberto. */
  limite: { total: number; valor: number } | null
  metas: MetaPeriodo[]
  hoje: string
  /** Limites por categoria; aqui só aparecem os que já passaram de 80%. */
  orcamentos: OrcamentoCategoria[]
  nomeCategoria: (key: string) => string
}

const NOMES_DIA_LONGOS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

const Linha: React.FC<{ titulo: string; gasto: number; meta: number; detalhe: React.ReactNode; destaque?: React.ReactNode }> = ({
  titulo, gasto, meta, detalhe, destaque,
}) => {
  const estourou = gasto > meta
  const pct = meta > 0 ? Math.min(100, Math.round((gasto / meta) * 100)) : 100
  return (
    <li className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex items-center gap-1.5 min-w-0 text-sm text-on-surface">
          <span className="truncate">{titulo}</span>
          {destaque}
        </span>
        <span className="shrink-0 text-sm tabular-nums">
          <span className={`font-semibold ${estourou ? 'text-error' : 'text-on-surface'}`}>{formatBRL(gasto)}</span>
          <span className="text-on-surface-variant text-xs"> de {formatBRL(meta)}</span>
        </span>
      </div>
      <div
        className="h-1.5 rounded-full bg-surface-container overflow-hidden"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${titulo}: meta usada`}
      >
        <div className={`h-full rounded-full ${estourou ? 'bg-error' : 'bg-primary'}`} style={{ width: `${pct}%` }} />
      </div>
      <p className={`text-xs ${estourou ? 'text-error' : 'text-on-surface-variant'}`}>{detalhe}</p>
    </li>
  )
}

const Sequencia: React.FC<{ n: number }> = ({ n }) =>
  n >= 2 ? (
    <span className="shrink-0 flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-tertiary/15 text-tertiary text-[10px] font-semibold">
      <span className="material-symbols-outlined text-sm" aria-hidden="true">local_fire_department</span>
      {n} seguidos
    </span>
  ) : null

/**
 * Metas que valem hoje, no topo do dia a dia: quem anota o gasto vê na hora
 * quanto ainda cabe no fim de semana, no mês e nas metas por período.
 */
const MetasAgoraGastos: React.FC<Props> = ({
  metaSemanal, recentes, fimDow, limite, metas, hoje, orcamentos, nomeCategoria,
}) => {
  const apertados = orcamentos.filter((o) => o.pct >= 80)
  const emAndamento = metas.filter((m) => situacaoMeta(m, hoje).estado === 'andamento')
  const temSemanal = metaSemanal !== null && recentes !== null

  if (!temSemanal && !limite && emAndamento.length === 0 && apertados.length === 0) {
    return (
      <Link
        to="/gastos/metas"
        className="flex items-center gap-1.5 min-h-[44px] px-3 w-fit rounded-xl text-xs font-semibold border border-dashed border-outline-variant text-on-surface-variant hover:text-primary hover:border-primary/50 transition-colors"
      >
        <span aria-hidden="true" className="material-symbols-outlined text-base">flag</span>
        Criar meta de gastos (fim de semana, mês, viagem…)
      </Link>
    )
  }

  const ultimoFechado = recentes?.fins.find((f) => !f.emAndamento) ?? null

  return (
    <section className="glass-card rounded-2xl border border-outline-variant/50 p-5 space-y-4" aria-label="Metas agora">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-on-surface">Metas agora</h2>
        <Link to="/gastos/metas" className="inline-flex items-center min-h-[44px] -my-2.5 text-xs text-primary hover:text-primary/80 font-medium">
          Ver metas →
        </Link>
      </div>

      <ul className="space-y-4">
        {temSemanal && recentes.atual && (
          <Linha
            titulo="Fim de semana"
            gasto={recentes.atual.total}
            meta={metaSemanal}
            detalhe={<span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">{recentes.atual.total > metaSemanal
              ? `${formatBRL(recentes.atual.total - metaSemanal)} acima da meta (${formatDate(recentes.atual.inicio, 'dd/MM')} a ${formatDate(recentes.atual.fim, 'dd/MM')})`
              : `${formatBRL(metaSemanal - recentes.atual.total)} disponíveis até ${NOMES_DIA_LONGOS[fimDow]} (${formatDate(recentes.atual.fim, 'dd/MM')})`}<Sequencia n={recentes.sequencia} /></span>}
          />
        )}

        {temSemanal && !recentes.atual && (
          <li className="flex items-start justify-between gap-3">
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-sm text-on-surface">
                Fim de semana
                <Sequencia n={recentes.sequencia} />
              </span>
              <span className="block text-xs text-on-surface-variant">
                Próximo começa {recentes.proximoInicio && formatDate(recentes.proximoInicio, "EEEE, dd/MM")} · meta de {formatBRL(metaSemanal)}
              </span>
            </span>
            {ultimoFechado && (
              <span className="shrink-0 text-right">
                <span className={`flex items-center justify-end gap-1 text-sm font-semibold tabular-nums ${ultimoFechado.dentroDaMeta ? 'text-on-surface' : 'text-error'}`}>
                  <span
                    className={`material-symbols-outlined text-base ${ultimoFechado.dentroDaMeta ? 'text-tertiary' : 'text-error'}`}
                    role="img"
                    aria-label={ultimoFechado.dentroDaMeta ? 'dentro da meta' : 'acima da meta'}
                  >
                    {ultimoFechado.dentroDaMeta ? 'check_circle' : 'error'}
                  </span>
                  {formatBRL(ultimoFechado.total)}
                </span>
                <span className="block text-[11px] text-on-surface-variant">no último</span>
              </span>
            )}
          </li>
        )}

        {limite && (
          <Linha
            titulo="Limite do mês"
            gasto={limite.total}
            meta={limite.valor}
            detalhe={limite.total > limite.valor
              ? `${formatBRL(limite.total - limite.valor)} acima do limite`
              : `${formatBRL(limite.valor - limite.total)} restantes`}
          />
        )}

        {apertados.map((o) => (
          <Linha key={o.category} titulo={nomeCategoria(o.category)} gasto={o.gasto} meta={o.limite} detalhe={textoOrcamento(o)} />
        ))}

        {emAndamento.map((m) => {
          const s = situacaoMeta(m, hoje)
          return (
            <Linha
              key={m.id}
              titulo={m.name}
              gasto={m.spent}
              meta={m.amount}
              detalhe={s.estourou
                ? `${formatBRL(-s.disponivel)} acima da meta`
                : s.diasRestantes === 1
                  ? `${formatBRL(s.disponivel)} disponíveis hoje, último dia`
                  : `${formatBRL(s.porDia ?? 0)}/dia nos ${s.diasRestantes} dias que faltam`}
            />
          )
        })}
      </ul>
    </section>
  )
}

export default MetasAgoraGastos
