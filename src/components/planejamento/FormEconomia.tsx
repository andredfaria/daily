import React, { useState } from 'react'
import type { DadosEconomia } from '../../api/planejamento'
import type { MetaEconomia } from '../../types'
import { ICONES_CATEGORIA } from '../../utils/categoriasGasto'
import { formatNumericInput, parseNumericInput } from '../../utils/numberInput'
import NumberField from '../ui/NumberField'

/** Os que combinam com um objetivo; o backend aceita qualquer um de ICONES_CATEGORIA. */
const ICONES = ['savings', 'flight', 'home', 'directions_car', 'school', 'shield', 'devices', 'celebration', 'favorite', 'child_care', 'pets', 'redeem']
  .filter((i) => ICONES_CATEGORIA.includes(i))

interface Props {
  inicial?: MetaEconomia
  onSalvar: (dados: DadosEconomia) => Promise<boolean>
  onCancelar: () => void
}

const FormEconomia: React.FC<Props> = ({ inicial, onSalvar, onCancelar }) => {
  const [nome, setNome] = useState(inicial?.name ?? '')
  const [icone, setIcone] = useState(inicial?.icon ?? 'savings')
  const [valor, setValor] = useState(inicial ? formatNumericInput(inicial.target_amount, 2, { padDecimals: true }) : '')
  const [data, setData] = useState(inicial?.target_date ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const id = inicial?.id ?? 'nova'

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    const alvo = parseNumericInput(valor)
    if (!nome.trim()) return setErro('Dê um nome para a meta.')
    if (alvo === null || alvo <= 0) return setErro('Informe quanto quer juntar.')
    setErro(null)
    setSalvando(true)
    if (await onSalvar({ name: nome.trim(), icon: icone, target_amount: alvo, target_date: data || null })) onCancelar()
    else setSalvando(false)
  }

  return (
    <form
      onSubmit={salvar}
      onKeyDown={(e) => e.key === 'Escape' && onCancelar()}
      className="glass-card rounded-2xl border border-primary/30 p-4 md:p-6 space-y-4"
      aria-label={inicial ? `Editar meta ${inicial.name}` : 'Nova meta de economia'}
    >
      <div>
        <label className="label" htmlFor={`economia-nome-${id}`}>Para quê</label>
        <input
          id={`economia-nome-${id}`}
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          maxLength={60}
          placeholder="Viagem, reserva de emergência, carro…"
          autoFocus
          className="input-field"
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <NumberField label="Quanto juntar" mode="currency" min={0} prefix="R$" placeholder="0,00" value={valor} onChange={setValor} />
        <div>
          <label className="label" htmlFor={`economia-data-${id}`}>Até quando (opcional)</label>
          <input id={`economia-data-${id}`} type="date" value={data} onChange={(e) => setData(e.target.value)} className="input-field" />
        </div>
      </div>
      <fieldset>
        <legend className="label">Ícone</legend>
        <div className="flex flex-wrap gap-2">
          {ICONES.map((i) => (
            <label
              key={i}
              className={`w-11 h-11 flex items-center justify-center rounded-xl cursor-pointer transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary ${
                i === icone ? 'bg-primary/20 text-primary' : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <input type="radio" name={`economia-icone-${id}`} value={i} checked={i === icone} onChange={() => setIcone(i)} className="sr-only" />
              <span className="material-symbols-outlined text-icone-md" aria-hidden="true">{i}</span>
              <span className="sr-only">{i.replace(/_/g, ' ')}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {erro && <p role="alert" className="text-xs text-error">{erro}</p>}
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onCancelar} className="btn-ghost min-h-[44px]">Cancelar</button>
        <button type="submit" disabled={salvando} className="btn-primary min-h-[44px]">{salvando ? 'Salvando…' : 'Salvar meta'}</button>
      </div>
    </form>
  )
}

export default FormEconomia
