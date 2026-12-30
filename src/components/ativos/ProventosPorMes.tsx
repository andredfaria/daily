import React from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatBRL } from '../../utils/format'
import { nomeDoMes } from '../ui/SeletorMes'

interface Props {
  ano: number
  porMes: Array<{ mes: string; total: number }>
}

// Recharts precisa de hex literal: primary, outline-variant e on-surface-variant.
const COR = '#c0c1ff'
const GRADE = '#464554'
const EIXO = '#c7c4d7'

const Dica: React.FC<any> = ({ active, payload }) => {
  if (!active || !payload?.length) return null
  const { mes, total } = payload[0].payload
  return (
    <div className="rounded-xl bg-surface-container-high px-4 py-2 text-xs shadow-lg">
      <p className="text-on-surface-variant">{nomeDoMes(mes)}</p>
      <p className="text-sm font-semibold text-on-surface tabular-nums">{formatBRL(total)}</p>
    </div>
  )
}

/** Um valor por mês do ano. A lista de proventos da página é a versão em texto. */
const ProventosPorMes: React.FC<Props> = ({ ano, porMes }) => {
  const maior = porMes.reduce((m, p) => (p.total > m.total ? p : m), porMes[0])
  return (
    <section className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6">
      <h2 className="text-xl font-semibold text-on-surface">Recebido por mês em {ano}</h2>
      <p className="text-xs text-on-surface-variant mb-4">
        Maior mês: {nomeDoMes(maior.mes, 'MMMM')}, com {formatBRL(maior.total)}
      </p>
      <div
        className="w-full h-48"
        role="img"
        aria-label={`Proventos por mês em ${ano}: ${porMes.filter((p) => p.total > 0).map((p) => `${nomeDoMes(p.mes, 'MMMM')} ${formatBRL(p.total)}`).join(', ')}.`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={porMes} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={GRADE} strokeOpacity={0.3} />
            <XAxis
              dataKey="mes" interval={0} axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: EIXO }}
              tickFormatter={(m: string) => nomeDoMes(m, 'MMM').slice(0, 3).toLowerCase()}
            />
            <YAxis
              width={40} axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: EIXO }}
              tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}k` : String(v))}
            />
            <Tooltip content={<Dica />} cursor={{ fill: COR, fillOpacity: 0.08 }} />
            <Bar dataKey="total" fill={COR} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

export default ProventosPorMes
