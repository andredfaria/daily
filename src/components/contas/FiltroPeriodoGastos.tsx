import React, { useState } from 'react'
import { formatDate } from '../../utils/format'
import { atalhosPeriodo, diasEntre, validarPeriodo, type Periodo } from '../../utils/periodoGastos'

interface Props {
  hoje: string
  /** Mês aberto: sugestão inicial do formulário quando não há período. */
  mes: string
  onAplicar: (periodo: Periodo) => void
  onCancelar: () => void
  inicial: Periodo | null
}

export const rotuloPeriodo = (p: Periodo) => {
  if (p.inicio === p.fim) return formatDate(p.inicio, 'dd/MM/yy')
  const mesmoAno = p.inicio.slice(0, 4) === p.fim.slice(0, 4)
  return `${formatDate(p.inicio, mesmoAno ? 'dd/MM' : 'dd/MM/yy')} a ${formatDate(p.fim, 'dd/MM/yy')}`
}

export const duracaoPeriodo = (p: Periodo) => {
  const dias = diasEntre(p.inicio, p.fim) + 1
  return dias === 1 ? '1 dia' : `${dias} dias`
}

/** Formulário "de … até", com atalhos que já aplicam. Esc cancela. */
const FiltroPeriodoGastos: React.FC<Props> = ({ hoje, mes, onAplicar, onCancelar, inicial }) => {
  const [inicio, setInicio] = useState(inicial?.inicio ?? `${mes}-01`)
  const [fim, setFim] = useState(inicial?.fim ?? (hoje.startsWith(mes) ? hoje : `${mes}-01`))
  const [erro, setErro] = useState<string | null>(null)

  const aplicar = (e: React.FormEvent) => {
    e.preventDefault()
    const problema = validarPeriodo(inicio, fim)
    if (problema) return setErro(problema)
    onAplicar({ inicio, fim })
  }

  return (
    <form
      onSubmit={aplicar}
      onKeyDown={(e) => e.key === 'Escape' && onCancelar()}
      className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6 space-y-4"
      aria-label="Filtrar gastos por período"
    >
      <div>
        <h2 className="text-xl font-semibold text-on-surface">Filtrar por período</h2>
        <p className="text-xs text-on-surface-variant">Escolha o primeiro e o último dia; pode atravessar meses.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {atalhosPeriodo(hoje).map((a) => (
          <button
            key={a.rotulo}
            type="button"
            onClick={() => onAplicar({ inicio: a.inicio, fim: a.fim })}
            className="min-h-[44px] px-4 rounded-full text-xs font-semibold bg-surface-container text-on-surface-variant hover:text-primary hover:bg-primary/15 transition-colors cursor-pointer"
          >
            {a.rotulo}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label" htmlFor="periodo-inicio">De</label>
          <input
            id="periodo-inicio"
            type="date"
            value={inicio}
            onChange={(e) => {
              setInicio(e.target.value)
              setErro(null)
              // Fim antes do novo início acompanha, para não travar no erro.
              if (e.target.value && fim < e.target.value) setFim(e.target.value)
            }}
            className="input-field"
            autoFocus
          />
        </div>
        <div>
          <label className="label" htmlFor="periodo-fim">Até</label>
          <input
            id="periodo-fim"
            type="date"
            value={fim}
            min={inicio}
            onChange={(e) => { setFim(e.target.value); setErro(null) }}
            className="input-field"
          />
        </div>
      </div>
      {erro && <p className="text-xs text-error">{erro}</p>}

      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onCancelar} className="btn-ghost min-h-[44px]">Cancelar</button>
        <button type="submit" className="btn-primary min-h-[44px]">Ver período</button>
      </div>
    </form>
  )
}

export default FiltroPeriodoGastos
