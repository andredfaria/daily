import React, { useState } from 'react'
import type { DadosReceita } from '../../api/planejamento'
import type { Receita, TipoReceita } from '../../types'
import { formatNumericInput, parseNumericInput } from '../../utils/numberInput'
import NumberField from '../ui/NumberField'
import Select from '../ui/Select'

interface Props {
  inicial?: Receita
  /** Dia que vem preenchido na receita nova. */
  dia: string
  onSalvar: (dados: DadosReceita) => Promise<boolean>
  onCancelar: () => void
}

const FormReceita: React.FC<Props> = ({ inicial, dia, onSalvar, onCancelar }) => {
  const [nome, setNome] = useState(inicial?.name ?? '')
  const [valor, setValor] = useState(inicial ? formatNumericInput(inicial.amount, 2, { padDecimals: true }) : '')
  const [tipo, setTipo] = useState<TipoReceita>(inicial?.kind ?? 'monthly')
  const [data, setData] = useState(inicial?.data ?? dia)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const id = inicial?.id ?? 'nova'

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    const amount = parseNumericInput(valor)
    if (!nome.trim()) return setErro('Dê um nome para a receita.')
    if (amount === null || amount <= 0) return setErro('Informe o valor.')
    if (!data) return setErro('Informe o dia.')
    setErro(null)
    setSalvando(true)
    if (await onSalvar({ name: nome.trim(), amount, kind: tipo, received_on: data })) onCancelar()
    else setSalvando(false)
  }

  return (
    <form
      onSubmit={salvar}
      onKeyDown={(e) => e.key === 'Escape' && onCancelar()}
      className="space-y-3 rounded-xl bg-surface-container/40 p-3"
      aria-label={inicial ? `Editar receita ${inicial.name}` : 'Nova receita'}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor={`receita-nome-${id}`}>Nome</label>
          <input
            id={`receita-nome-${id}`}
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            maxLength={120}
            placeholder="Salário, freela, aluguel recebido…"
            autoFocus
            className="input-field"
          />
        </div>
        <NumberField label="Valor" mode="currency" min={0} prefix="R$" placeholder="0,00" value={valor} onChange={setValor} />
        <div>
          <label className="label" htmlFor={`receita-tipo-${id}`}>Repete</label>
          <Select
            id={`receita-tipo-${id}`}
            value={tipo}
            onChange={setTipo}
            options={[
              { value: 'monthly', label: 'Todo mês', icon: 'event_repeat' },
              { value: 'once', label: 'Só uma vez', icon: 'event' },
            ]}
          />
        </div>
        <div>
          <label className="label" htmlFor={`receita-dia-${id}`}>{tipo === 'monthly' ? 'Primeiro recebimento' : 'Dia'}</label>
          <input
            id={`receita-dia-${id}`}
            type="date"
            value={data}
            onChange={(e) => setData(e.target.value)}
            className="input-field"
          />
        </div>
      </div>
      {inicial?.kind === 'monthly' && (
        <p className="text-xs text-on-surface-variant">A mudança vale deste mês em diante. Os meses anteriores ficam como estavam.</p>
      )}
      {erro && <p role="alert" className="text-xs text-error">{erro}</p>}
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onCancelar} className="btn-ghost min-h-[44px]">Cancelar</button>
        <button type="submit" disabled={salvando} className="btn-primary min-h-[44px]">{salvando ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </form>
  )
}

export default FormReceita
