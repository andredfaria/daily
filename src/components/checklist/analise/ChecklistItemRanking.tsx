import React from 'react'
import type { ChecklistItemStat } from '../../../types'

interface ChecklistItemRankingProps {
  itemStats: ChecklistItemStat[]
}

export const ChecklistItemRanking: React.FC<ChecklistItemRankingProps> = ({ itemStats }) => {
  if (!itemStats.length) return null

  const sorted = [...itemStats].sort((a, b) => {
    if (a.total_polls === 0 && b.total_polls === 0) return 0
    if (a.total_polls === 0) return 1
    if (b.total_polls === 0) return -1
    return b.pct - a.pct
  })

  return (
    <div className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6">
      <h2 className="text-xl font-semibold text-on-surface mb-1">Ranking de Itens</h2>
      <p className="text-xs text-on-surface-variant mb-4">Taxa de conclusão de cada item nos últimos 30 dias</p>
      <div className="space-y-4">
        {sorted.map((stat, i) => (
          <div key={stat.text} className="space-y-1">
            <div className="flex items-center gap-4">
              <span className="text-xs font-semibold text-on-surface-variant w-4 flex-shrink-0 text-right">{i + 1}</span>
              <span className="text-xs text-on-surface w-28 flex-shrink-0 truncate" title={stat.text}>{stat.text}</span>
              {stat.total_polls === 0 ? (
                <span className="text-xs text-on-surface-variant italic">sem dados ainda</span>
              ) : (
                <>
                  <div className="flex-1 h-2.5 rounded-full bg-outline-variant/30 overflow-hidden">
                    <div
                      className={`h-2.5 rounded-full transition-all duration-700 ${stat.pct >= 100 ? 'bg-tertiary' : 'bg-primary'}`}
                      style={{ width: `${Math.min(stat.pct, 100)}%` }}
                    />
                  </div>
                  <span className="text-xs font-medium text-on-surface-variant w-10 text-right">{stat.pct}%</span>
                </>
              )}
            </div>
            {!!stat.weekly_goal && (
              <p className="text-xs text-on-surface-variant pl-[1.75rem] sm:pl-[8.75rem] tabular-nums">
                Meta de {stat.weekly_goal}x por semana:{' '}
                <span className={stat.week_done >= stat.weekly_goal ? 'text-tertiary' : 'text-on-surface'}>{stat.week_done} nesta semana</span>
                {stat.weeks_streak > 1 && ` · ${stat.weeks_streak} semanas seguidas`}
              </p>
            )}
            {(stat.streak_current > 0 || stat.streak_best > 0) && (
              <p className="text-xs text-on-surface-variant pl-[8.75rem] flex items-center gap-1">
                <span
                  aria-hidden="true"
                  className="material-symbols-outlined text-orange-400 text-icone-sm"
                  style={{ fontVariationSettings: "'FILL' 1" }}
                >
                  local_fire_department
                </span>
                {stat.streak_current} {stat.streak_current === 1 ? 'dia' : 'dias'}
                {stat.streak_current !== stat.streak_best && ` · recorde ${stat.streak_best}`}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
