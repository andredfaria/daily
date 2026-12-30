import React from 'react'

interface StatCardProps {
  icon: string
  label: string
  value: string | number
  sub?: string
  /** O número da tela: ocupa a linha inteira, em 32px. Um por tela, sempre o primeiro da grade. */
  destaque?: boolean
  /** Só para o que pede atenção; sem isso o ícone fica neutro. */
  alerta?: boolean
}

export const StatCard: React.FC<StatCardProps> = ({ icon, label, value, sub, destaque = false, alerta = false }) => (
  <div
    className={`glass-card rounded-2xl border p-4 md:p-6 animate-fadeIn ${
      // Com o destaque no topo, a sobra ímpar da grade de duas colunas ocupa a linha.
      destaque ? 'col-span-full border-primary/30' : 'border-outline-variant/50 max-md:last:even:col-span-2'
    }`}
  >
    <div className="flex items-start justify-between gap-2">
      <p className="text-sm text-on-surface-variant">{label}</p>
      <span className={`material-symbols-outlined text-icone-md ${alerta ? 'text-error' : 'text-on-surface-variant'}`} aria-hidden="true">{icon}</span>
    </div>
    {/* No celular são dois cards por linha: valor comprido em 20px passava da borda. */}
    <p className={`mt-2 font-semibold tabular-nums text-on-surface ${
      destaque ? 'text-3xl tracking-tight' : String(value).length > 12 ? 'text-base sm:text-xl' : 'text-xl'
    }`}>
      {value}
    </p>
    {sub && <p className="mt-1 text-xs text-on-surface-variant">{sub}</p>}
  </div>
)
