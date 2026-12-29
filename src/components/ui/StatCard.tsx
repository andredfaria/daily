import React from 'react'

interface StatCardProps {
  icon: string
  label: string
  value: string | number
  iconColor: string
  iconBg: string
  sub?: string
}

/** No celular são dois cards por linha: valor comprido em letra grande passava da borda. */
const tamanho = (texto: string): string => (texto.length > 13 ? 'text-base' : texto.length > 9 ? 'text-lg' : 'text-2xl')

export const StatCard: React.FC<StatCardProps> = ({ icon, label, value, iconColor, iconBg, sub }) => (
  <div className="glass-card rounded-2xl border border-outline-variant/50 p-4 sm:p-5 animate-fadeIn">
    <div className="flex items-center justify-between mb-3">
      <div className={`w-9 h-9 rounded-xl ${iconBg} flex items-center justify-center`}>
        <span className={`material-symbols-outlined text-lg ${iconColor}`} aria-hidden="true">{icon}</span>
      </div>
    </div>
    <div className={`${tamanho(String(value))} sm:text-2xl font-bold text-on-surface mb-0.5 tabular-nums`}>{value}</div>
    <div className="text-xs text-on-surface-variant font-medium">{label}</div>
    {sub && <div className="text-xs text-on-surface-variant mt-0.5">{sub}</div>}
  </div>
)
