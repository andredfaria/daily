import React from 'react'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'
import type { AssetBenchmarkResponse } from '../../../types'
import { formatDate, formatPctComSinal } from '../../../utils/format'

// Mesma paleta da alocação: lavanda é a carteira (primary), menta e amarelo
// ficam para as referências. Recharts precisa de hex literal.
const SERIES = [
  { chave: 'carteira', rotulo: 'Carteira', cor: '#c0c1ff' },
  { chave: 'cdi', rotulo: 'CDI', cor: '#7fd8a0' },
  { chave: 'ibov', rotulo: 'IBOV', cor: '#facc15' },
] as const

interface Props {
  dados: AssetBenchmarkResponse | null
}

export const CarteiraVsIndices: React.FC<Props> = ({ dados }) => {
  const pontos = dados?.pontos ?? []
  const ultimo = pontos[pontos.length - 1]
  const visiveis = SERIES.filter(
    (s) =>
      s.chave === 'carteira' ||
      (s.chave === 'cdi' && dados?.cdi_disponivel) ||
      (s.chave === 'ibov' && dados?.ibov_disponivel),
  )
  const faltando = [
    !dados?.cdi_disponivel ? 'CDI' : null,
    !dados?.ibov_disponivel ? 'IBOV' : null,
  ].filter(Boolean)

  return (
    <div className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6">
      <h2 className="text-xl font-semibold text-on-surface">Carteira vs CDI e IBOV</h2>
      <p className="text-xs text-on-surface-variant mb-4">
        {pontos.length > 0
          ? `Ações, FIIs e cripto desde ${formatDate(pontos[0].date)}, sem contar aportes`
          : 'Ações, FIIs e cripto, sem contar aportes'}
      </p>

      {pontos.length < 2 || !ultimo ? (
        <div className="py-8 text-center">
          <span aria-hidden="true" className="material-symbols-outlined text-icone-xl text-on-surface-variant mb-2 block">compare_arrows</span>
          <p className="text-sm text-on-surface-variant">
            {dados === null ? 'Não foi possível carregar o comparativo' : 'Precisa de pelo menos dois dias de coleta'}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 mb-4">
            {visiveis.map((s) => {
              const valor = ultimo[s.chave]
              return (
                <div key={s.chave} className="rounded-xl bg-surface-container-high/50 px-4 py-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: s.cor }} aria-hidden />
                    <span className="text-xs text-on-surface-variant">{s.rotulo}</span>
                  </div>
                  <p className="text-sm font-semibold text-on-surface tabular-nums mt-1">
                    {valor === null ? '—' : formatPctComSinal(valor)}
                  </p>
                </div>
              )
            })}
          </div>

          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={pontos} margin={{ top: 4, right: 4, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#464554" strokeOpacity={0.3} vertical={false} />
                <ReferenceLine y={0} stroke="#908fa0" strokeWidth={1} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(d: string) => formatDate(d, 'dd/MM')}
                  tick={{ fontSize: 12, fill: '#c7c4d7' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v: number) => `${v.toFixed(0)}%`}
                  tick={{ fontSize: 12, fill: '#c7c4d7' }}
                  axisLine={false}
                  tickLine={false}
                  width={38}
                />
                <Tooltip
                  formatter={(valor: any, nome: any) => [
                    formatPctComSinal(Number(valor)),
                    SERIES.find((s) => s.chave === nome)?.rotulo ?? nome,
                  ]}
                  labelFormatter={(d: any) => formatDate(String(d))}
                  contentStyle={{ background: '#1f1f25', border: 'none', borderRadius: 12, fontSize: 12 }}
                />
                {visiveis.map((s) => (
                  <Line
                    key={s.chave}
                    type="monotone"
                    dataKey={s.chave}
                    stroke={s.cor}
                    strokeWidth={s.chave === 'carteira' ? 2 : 1.5}
                    dot={false}
                    connectNulls
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>

          {faltando.length > 0 && (
            <p className="text-xs text-on-surface-variant mt-4">
              {faltando.join(' e ')} indisponível no momento.
            </p>
          )}
        </>
      )}
    </div>
  )
}
