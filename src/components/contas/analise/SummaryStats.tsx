import React from 'react'
import type { ByCategoryResponse, ProjectionResponse } from '../../../types'
import { infoCategoria } from '../../../utils/categoriasGasto'
import { useCategorias } from '../../../hooks/useCategorias'
import { formatBRL } from '../../../utils/format'
import { StatCard } from '../../ui/StatCard'
import { SkeletonStatCard } from '../../ui/Skeleton'

interface SummaryStatsProps {
  byCat: ByCategoryResponse | null
  history: ProjectionResponse | null
  projection: ProjectionResponse | null
  loading: boolean
}

export const SummaryStats: React.FC<SummaryStatsProps> = ({ byCat, history, projection, loading }) => {
  const categorias = useCategorias()
  if (loading) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {Array.from({ length: 4 }).map((_, i) => <SkeletonStatCard key={i} />)}
      </div>
    )
  }

  const meses = history?.meses ?? []
  const current = meses[meses.length - 1]?.total ?? byCat?.total ?? 0
  const previous = meses.length > 1 ? meses[meses.length - 2]?.total : undefined

  let deltaIcon = 'trending_flat'
  let deltaValue = '—'
  if (previous !== undefined && previous > 0) {
    const deltaPct = Math.round(((current - previous) / previous) * 100)
    deltaIcon = deltaPct > 0 ? 'trending_up' : deltaPct < 0 ? 'trending_down' : 'trending_flat'
    deltaValue = `${deltaPct > 0 ? '+' : ''}${deltaPct}%`
  }

  const topCategory = byCat?.categorias?.[0]
  const nextMonth = projection?.meses?.[1]

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
      <StatCard destaque icon="payments" label="Total do mês" value={formatBRL(current)} />
      <StatCard icon={deltaIcon} alerta={deltaIcon === 'trending_up'} label="Vs. mês passado" value={deltaValue} />
      <StatCard
        icon="donut_large"
        label={topCategory ? `Maior categoria · ${topCategory.pct}%` : 'Maior categoria'}
        value={topCategory ? infoCategoria(topCategory.category, categorias).nome : '—'}
      />
      <StatCard
        icon="insights"
        label="Projeção próx. mês"
        value={nextMonth ? formatBRL(nextMonth.total) : '—'}
      />
    </div>
  )
}
