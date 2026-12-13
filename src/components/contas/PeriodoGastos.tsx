import React from 'react'
import { formatBRL, formatDate } from '../../utils/format'
import type { ResumoPeriodo } from '../../utils/periodoGastos'

interface Props {
  resumo: ResumoPeriodo
  categorias: Array<{ key: string; nome: string; icone: string; total: number; cor: string }>
  filtro: string | null
  onFiltrar: (key: string | null) => void
}

const Numero: React.FC<{ rotulo: string; valor: string; detalhe?: string; capitalizar?: boolean }> = ({ rotulo, valor, detalhe, capitalizar }) => (
  <div className="min-w-0">
    <p className="text-[11px] text-on-surface-variant uppercase tracking-wide">{rotulo}</p>
    <p className="text-base font-semibold text-on-surface truncate tabular-nums">{valor}</p>
    {detalhe && <p className={`text-[11px] text-on-surface-variant truncate ${capitalizar ? 'capitalize' : ''}`}>{detalhe}</p>}
  </div>
)

/** Resumo do período filtrado: total, média e por categoria (tocar filtra a lista). */
const PeriodoGastos: React.FC<Props> = ({ resumo, categorias, filtro, onFiltrar }) => {
  const maior = categorias[0]?.total ?? 0
  return (
    <section className="glass-card rounded-2xl border border-outline-variant/50 p-5 space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <Numero
          rotulo="Gastos"
          valor={String(resumo.quantidade)}
          detalhe={`em ${resumo.diasComGasto} ${resumo.diasComGasto === 1 ? 'dia' : 'dias'}`}
        />
        <Numero rotulo="Média/dia" valor={formatBRL(resumo.mediaPorDia)} detalhe={`${resumo.diasDecorridos} dias até hoje`} />
        <Numero
          rotulo="Maior dia"
          valor={resumo.maiorDia ? formatBRL(resumo.maiorDia.total) : '—'}
          detalhe={resumo.maiorDia ? formatDate(resumo.maiorDia.dia, 'EEE, dd/MM') : undefined}
          capitalizar
        />
      </div>

      {categorias.length > 0 && (
        <ul className="space-y-1 pt-3 border-t border-outline-variant/30">
          {categorias.map((c) => {
            const ativo = filtro === c.key
            const pct = resumo.total > 0 ? Math.round((c.total / resumo.total) * 100) : 0
            return (
              <li key={c.key}>
                <button
                  onClick={() => onFiltrar(ativo ? null : c.key)}
                  aria-pressed={ativo}
                  className={`w-full text-left rounded-xl px-2 py-1.5 space-y-1 transition-colors cursor-pointer ${
                    ativo ? 'bg-primary/15' : filtro ? 'opacity-50 hover:opacity-100' : 'hover:bg-surface-container-high'
                  }`}
                >
                  <span className="flex items-center gap-2 text-sm">
                    <span className="material-symbols-outlined text-base" style={{ color: c.cor }} aria-hidden="true">{c.icone}</span>
                    <span className="flex-1 truncate text-on-surface">{c.nome}</span>
                    <span className="text-[11px] text-on-surface-variant tabular-nums">{pct}%</span>
                    <span className="font-semibold text-on-surface tabular-nums">{formatBRL(c.total)}</span>
                  </span>
                  <span className="block h-1.5 rounded-full bg-surface-container overflow-hidden" aria-hidden="true">
                    <span className="block h-full rounded-full" style={{ width: `${maior > 0 ? (c.total / maior) * 100 : 0}%`, backgroundColor: c.cor }} />
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export default PeriodoGastos
