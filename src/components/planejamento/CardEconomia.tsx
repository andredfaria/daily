import React, { useState } from 'react'
import type { DadosDeposito } from '../../api/planejamento'
import type { MetaEconomia } from '../../types'
import { hojeLocal } from '../../utils/datas'
import { formatBRL, formatDate } from '../../utils/format'
import { parseNumericInput } from '../../utils/numberInput'
import { textoDaMeta } from '../../utils/planejamento'
import BarraProgresso from '../ui/BarraProgresso'
import BotaoIcone from '../ui/BotaoIcone'
import NumberField from '../ui/NumberField'

interface Props {
  meta: MetaEconomia
  onDepositar: (dados: DadosDeposito) => Promise<boolean>
  onApagarDeposito: (depositoId: string) => void
  onEditar: () => void
  onApagar: () => void
}

/** Lançamentos à vista antes do "ver todos". */
const VISIVEIS = 4

const CardEconomia: React.FC<Props> = ({ meta, onDepositar, onApagarDeposito, onEditar, onApagar }) => {
  const [lancando, setLancando] = useState<'guardar' | 'retirar' | null>(null)
  const [valor, setValor] = useState('')
  const [dia, setDia] = useState(hojeLocal())
  const [nota, setNota] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [aberto, setAberto] = useState(false)
  const [todos, setTodos] = useState(false)

  const abrir = (qual: 'guardar' | 'retirar') => {
    setLancando(qual)
    setValor('')
    setNota('')
    setErro(null)
    setDia(hojeLocal())
  }

  const lancar = async (e: React.FormEvent) => {
    e.preventDefault()
    const amount = parseNumericInput(valor)
    if (amount === null || amount <= 0) return setErro('Informe o valor.')
    if (lancando === 'retirar' && amount > meta.guardado) return setErro(`Há ${formatBRL(meta.guardado)} guardados nesta meta.`)
    setErro(null)
    setSalvando(true)
    if (await onDepositar({ amount, retirada: lancando === 'retirar', deposited_on: dia, note: nota.trim() || null })) setLancando(null)
    setSalvando(false)
  }

  const depositos = todos ? meta.depositos : meta.depositos.slice(0, VISIVEIS)

  return (
    <article className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6 space-y-4" aria-label={`Meta ${meta.name}`}>
      <div className="flex items-start gap-4">
        <span className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${meta.concluida ? 'bg-tertiary/15 text-tertiary' : 'bg-primary/15 text-primary'}`}>
          <span className="material-symbols-outlined text-icone-md" aria-hidden="true">{meta.concluida ? 'check_circle' : meta.icon}</span>
        </span>
        <div className="flex-1 min-w-0">
          <h2 className="text-base font-semibold text-on-surface truncate">{meta.name}</h2>
          <p className={`text-xs tabular-nums ${meta.atrasada ? 'text-error' : meta.concluida ? 'text-tertiary' : 'text-on-surface-variant'}`}>{textoDaMeta(meta)}</p>
        </div>
        <span className="flex -mt-1 -mr-2">
          <BotaoIcone icone="edit" rotulo={`Editar meta ${meta.name}`} onClick={onEditar} />
          <BotaoIcone icone="delete" rotulo={`Excluir meta ${meta.name}`} perigo className="-ml-2" onClick={onApagar} />
        </span>
      </div>

      <div className="space-y-2">
        <p className="flex items-baseline justify-between gap-4 tabular-nums">
          <span><span className="text-base font-semibold text-on-surface">{formatBRL(meta.guardado)}</span>
            <span className="text-xs text-on-surface-variant"> de {formatBRL(meta.target_amount)}</span></span>
          <span className="text-sm font-semibold text-on-surface-variant">{meta.pct}%</span>
        </p>
        <BarraProgresso pct={meta.pct} rotulo={`Progresso da meta ${meta.name}`} cor={meta.concluida ? 'tertiary' : 'primary'} />
      </div>

      {lancando ? (
        <form
          onSubmit={lancar}
          onKeyDown={(e) => e.key === 'Escape' && setLancando(null)}
          className="space-y-4 rounded-xl bg-surface-container/40 p-4"
          aria-label={lancando === 'guardar' ? 'Guardar dinheiro' : 'Retirar dinheiro'}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <NumberField
              label={lancando === 'guardar' ? 'Quanto guardou' : 'Quanto retirou'}
              mode="currency" min={0} prefix="R$" placeholder="0,00" value={valor} onChange={setValor} autoFocus
            />
            <div>
              <label className="label" htmlFor={`deposito-dia-${meta.id}`}>Dia</label>
              <input id={`deposito-dia-${meta.id}`} type="date" value={dia} max={hojeLocal()} onChange={(e) => setDia(e.target.value)} className="input-field" />
            </div>
          </div>
          <div>
            <label className="label" htmlFor={`deposito-nota-${meta.id}`}>Observação (opcional)</label>
            <input id={`deposito-nota-${meta.id}`} value={nota} onChange={(e) => setNota(e.target.value)} maxLength={120} className="input-field" />
          </div>
          {erro && <p role="alert" className="text-xs text-error">{erro}</p>}
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => setLancando(null)} className="btn-ghost min-h-[44px]">Cancelar</button>
            <button type="submit" disabled={salvando} className="btn-primary min-h-[44px]">
              {salvando ? 'Salvando…' : lancando === 'guardar' ? 'Guardar' : 'Retirar'}
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button onClick={() => abrir('guardar')} className="btn-ghost min-h-[44px] bg-primary/10 text-primary">
            <span className="material-symbols-outlined text-icone-md" aria-hidden="true">add</span>Guardar
          </button>
          {meta.guardado > 0 && (
            <button onClick={() => abrir('retirar')} className="btn-ghost min-h-[44px]">
              <span className="material-symbols-outlined text-icone-md" aria-hidden="true">remove</span>Retirar
            </button>
          )}
          {meta.depositos.length > 0 && (
            <button onClick={() => setAberto((a) => !a)} aria-expanded={aberto} className="btn-ghost min-h-[44px] ml-auto">
              Lançamentos
              <span className={`material-symbols-outlined text-icone-md transition-transform ${aberto ? 'rotate-180' : ''}`} aria-hidden="true">expand_more</span>
            </button>
          )}
        </div>
      )}

      {aberto && (
        <div>
          <ul className="divide-y divide-outline-variant/30">
            {depositos.map((d) => (
              <li key={d.id} className="flex items-center gap-2 text-sm">
                <span className="flex-1 min-w-0">
                  <span className="text-on-surface tabular-nums">{formatDate(d.deposited_on, 'dd/MM/yy')}</span>
                  {d.note && <span className="block text-xs text-on-surface-variant truncate">{d.note}</span>}
                </span>
                <span className={`font-semibold tabular-nums ${d.amount < 0 ? 'text-error' : 'text-on-surface'}`}>
                  {d.amount < 0 ? '−' : '+'}{formatBRL(Math.abs(d.amount))}
                </span>
                <BotaoIcone icone="delete" rotulo={`Excluir lançamento de ${formatDate(d.deposited_on, 'dd/MM')}`} perigo onClick={() => onApagarDeposito(d.id)} />
              </li>
            ))}
          </ul>
          {meta.depositos.length > VISIVEIS && (
            <button onClick={() => setTodos((t) => !t)} className="min-h-[44px] text-xs text-primary hover:text-primary/80 font-medium cursor-pointer">
              {todos ? 'Mostrar menos' : `Ver todos os ${meta.depositos.length}`}
            </button>
          )}
        </div>
      )}
    </article>
  )
}

export default CardEconomia
