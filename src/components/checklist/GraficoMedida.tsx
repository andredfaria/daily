import React from 'react'
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatDate } from '../../utils/format'
import { formatMedida, type Medida, type PontoMedida } from '../../utils/medidas'

const EIXO = { fontSize: 11, fill: '#c7c4d7' }

/** Últimos 30 dias: barra no que soma por dia, linha no que é leitura. A tracejada é a meta. */
const GraficoMedida: React.FC<{ medida: Medida; pontos: PontoMedida[] }> = ({ medida: m, pontos }) => (
  <div className="mt-4 h-36" role="img" aria-label={`${m.name} nos últimos 30 dias`}>
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={pontos} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#464554" vertical={false} />
        <XAxis dataKey="dia" tickFormatter={(d: string) => formatDate(d, 'dd/MM')} tick={EIXO} axisLine={{ stroke: '#464554' }} tickLine={false} minTickGap={32} />
        {/* Leitura não parte do zero: 82 e 83 kg pareceriam a mesma linha. */}
        <YAxis
          tick={EIXO} width={44} axisLine={false} tickLine={false}
          domain={m.mode === 'sum' ? [0, (max: number) => Math.max(max, m.goal ?? 0)] : ['auto', 'auto']}
          tickFormatter={(v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}
        />
        <Tooltip
          formatter={(v: any) => [formatMedida(Number(v), m.unit), m.name]}
          labelFormatter={(d: any) => formatDate(String(d))}
          contentStyle={{ background: '#1f1f25', border: '1px solid #464554', borderRadius: 12, fontSize: 12 }}
          cursor={{ fill: '#ffffff10' }}
        />
        {m.mode === 'sum'
          ? <Bar dataKey="valor" fill="#c0c1ff" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
          : <Line dataKey="valor" stroke="#c0c1ff" strokeWidth={2} dot={{ r: 3, fill: '#c0c1ff' }} connectNulls isAnimationActive={false} />}
        {m.goal !== null && <ReferenceLine y={m.goal} ifOverflow="extendDomain" stroke="#908fa0" strokeDasharray="4 4" />}
      </ComposedChart>
    </ResponsiveContainer>
  </div>
)

export default GraficoMedida
