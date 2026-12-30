import React, { useState } from 'react'
import type { DadosProvento } from '../../api/investimentos'
import type { AssetKind, Provento, TipoProvento } from '../../types'
import { hojeLocal } from '../../utils/datas'
import { formatNumericInput, parseNumericInput } from '../../utils/numberInput'
import NumberField from '../ui/NumberField'
import Select from '../ui/Select'

interface Props {
  inicial?: Provento
  ativos: Array<{ id: string; ticker: string; kind: AssetKind }>
  onSalvar: (dados: DadosProvento) => Promise<boolean>
  onCancelar: () => void
}

const TIPOS: Array<{ value: TipoProvento; label: string }> = [
  { value: 'dividendo', label: 'Dividendo' },
  { value: 'jcp', label: 'Juros sobre capital (JCP)' },
  { value: 'rendimento', label: 'Rendimento' },
]

const tipoComum = (kind?: AssetKind): TipoProvento => (kind === 'stock' ? 'dividendo' : 'rendimento')

const FormProvento: React.FC<Props> = ({ inicial, ativos, onSalvar, onCancelar }) => {
  const [ativo, setAtivo] = useState(inicial?.ativo ?? (ativos.length === 1 ? ativos[0].id : ''))
  const [tipo, setTipo] = useState<TipoProvento>(inicial?.tipo ?? tipoComum(ativos[0]?.kind))
  const [data, setData] = useState(inicial?.data ?? hojeLocal())
  const [valor, setValor] = useState(inicial ? formatNumericInput(inicial.valor, 2, { padDecimals: true }) : '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const id = inicial?.id ?? 'novo'
  // Provento de ativo que já saiu da carteira: dá para corrigir o resto, não o ativo.
  const removido = !!inicial && !inicial.ativo

  const escolherAtivo = (novo: string) => {
    setAtivo(novo)
    if (!inicial) setTipo(tipoComum(ativos.find((a) => a.id === novo)?.kind))
  }

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    const v = parseNumericInput(valor)
    if (!ativo && !removido) return setErro('Escolha o ativo.')
    if (v === null || v <= 0) return setErro('Informe quanto recebeu.')
    if (!data) return setErro('Informe o dia do pagamento.')
    setErro(null)
    setSalvando(true)
    if (await onSalvar({ ...(ativo ? { ativo } : {}), tipo, data, valor: v })) onCancelar()
    else setSalvando(false)
  }

  return (
    <form
      onSubmit={salvar}
      onKeyDown={(e) => e.key === 'Escape' && onCancelar()}
      className="glass-card rounded-2xl border border-primary/30 p-4 md:p-6 space-y-4"
      aria-label={inicial ? `Editar provento de ${inicial.ticker}` : 'Novo provento'}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {removido ? (
          <p className="text-sm text-on-surface self-center">{inicial!.ticker} <span className="text-on-surface-variant">(fora da carteira)</span></p>
        ) : (
          <div>
            <label className="label" htmlFor={`provento-ativo-${id}`}>Ativo</label>
            <Select
              id={`provento-ativo-${id}`}
              value={ativo}
              onChange={escolherAtivo}
              options={ativos.map((a) => ({ value: a.id, label: a.ticker }))}
            />
          </div>
        )}
        <div>
          <label className="label" htmlFor={`provento-tipo-${id}`}>Tipo</label>
          <Select id={`provento-tipo-${id}`} value={tipo} onChange={setTipo} options={TIPOS} />
        </div>
        <NumberField
          label="Valor recebido" mode="currency" min={0} prefix="R$" placeholder="0,00" value={valor} onChange={setValor}
          hint={tipo === 'jcp' ? 'O que caiu na conta, já com o imposto descontado' : 'O que caiu na conta'}
        />
        <div>
          <label className="label" htmlFor={`provento-dia-${id}`}>Dia do pagamento</label>
          <input id={`provento-dia-${id}`} type="date" value={data} max={hojeLocal()} onChange={(e) => setData(e.target.value)} className="input-field" />
        </div>
      </div>
      {erro && <p role="alert" className="text-sm text-error">{erro}</p>}
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onCancelar} className="btn-ghost min-h-[44px]">Cancelar</button>
        <button type="submit" disabled={salvando} className="btn-primary min-h-[44px]">{salvando ? 'Salvando…' : 'Salvar provento'}</button>
      </div>
    </form>
  )
}

export default FormProvento
