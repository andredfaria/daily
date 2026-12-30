import React, { useState } from 'react'
import type { DadosTitulo } from '../../api/investimentos'
import type { Indexador, TipoTitulo, TituloRendaFixa } from '../../types'
import { hojeLocal } from '../../utils/datas'
import { formatNumericInput, parseNumericInput } from '../../utils/numberInput'
import { INDEXADORES, TIPOS_TITULO } from '../../utils/rendaFixa'
import Interruptor from '../ui/Interruptor'
import NumberField from '../ui/NumberField'
import Select from '../ui/Select'

interface Props {
  inicial?: TituloRendaFixa
  onSalvar: (dados: DadosTitulo) => Promise<boolean>
  onCancelar: () => void
}

const FormTitulo: React.FC<Props> = ({ inicial, onSalvar, onCancelar }) => {
  const [nome, setNome] = useState(inicial?.nome ?? '')
  const [tipo, setTipo] = useState<TipoTitulo>(inicial?.tipo ?? 'cdb')
  const [indexador, setIndexador] = useState<Indexador>(inicial?.indexador ?? 'cdi')
  const [taxa, setTaxa] = useState(inicial ? formatNumericInput(inicial.taxa, 4) : '')
  const [valor, setValor] = useState(inicial ? formatNumericInput(inicial.valor, 2, { padDecimals: true }) : '')
  const [inicio, setInicio] = useState(inicial?.inicio ?? hojeLocal())
  const [vencimento, setVencimento] = useState(inicial?.vencimento ?? '')
  const [isento, setIsento] = useState(inicial?.isento ?? false)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const id = inicial?.id ?? 'novo'
  const rende = INDEXADORES.find((i) => i.value === indexador)!

  const trocarTipo = (novo: TipoTitulo) => {
    setTipo(novo)
    setIsento(TIPOS_TITULO.find((t) => t.value === novo)!.isento)
  }

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    const aplicado = parseNumericInput(valor)
    // "Selic" e "IPCA" puros existem: ali a taxa vazia é zero.
    const t = parseNumericInput(taxa) ?? (indexador === 'selic' || indexador === 'ipca' ? 0 : null)
    if (!nome.trim()) return setErro('Dê um nome para reconhecer o título.')
    if (t === null || (t <= 0 && indexador !== 'selic' && indexador !== 'ipca')) return setErro('Informe a taxa.')
    if (aplicado === null || aplicado <= 0) return setErro('Informe quanto aplicou.')
    if (!inicio) return setErro('Informe o dia da aplicação.')
    if (vencimento && vencimento <= inicio) return setErro('O vencimento precisa ser depois da aplicação.')
    setErro(null)
    setSalvando(true)
    if (await onSalvar({ nome: nome.trim(), tipo, indexador, taxa: t, valor: aplicado, inicio, vencimento: vencimento || null, isento })) onCancelar()
    else setSalvando(false)
  }

  return (
    <form
      onSubmit={salvar}
      onKeyDown={(e) => e.key === 'Escape' && onCancelar()}
      className="glass-card rounded-2xl border border-primary/30 p-4 md:p-6 space-y-4"
      aria-label={inicial ? `Editar ${inicial.nome}` : 'Novo título de renda fixa'}
    >
      <div>
        <label className="label" htmlFor={`titulo-nome-${id}`}>Nome</label>
        <input
          id={`titulo-nome-${id}`}
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          maxLength={80}
          placeholder="CDB Banco X, Tesouro IPCA+ 2035…"
          autoFocus
          className="input-field"
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="label" htmlFor={`titulo-tipo-${id}`}>Tipo</label>
          <Select id={`titulo-tipo-${id}`} value={tipo} onChange={trocarTipo} options={TIPOS_TITULO} />
        </div>
        <NumberField label="Valor aplicado" mode="currency" min={0} prefix="R$" placeholder="0,00" value={valor} onChange={setValor} />
        <div>
          <label className="label" htmlFor={`titulo-rende-${id}`}>Rende</label>
          <Select id={`titulo-rende-${id}`} value={indexador} onChange={setIndexador} options={INDEXADORES} />
        </div>
        <NumberField label={rende.taxa} mode="decimal" decimals={4} min={0} suffix="%" placeholder={rende.exemplo} value={taxa} onChange={setTaxa} />
        <div>
          <label className="label" htmlFor={`titulo-inicio-${id}`}>Dia da aplicação</label>
          <input id={`titulo-inicio-${id}`} type="date" value={inicio} max={hojeLocal()} onChange={(e) => setInicio(e.target.value)} className="input-field" />
        </div>
        <div>
          <label className="label" htmlFor={`titulo-fim-${id}`}>Vencimento (opcional)</label>
          <input id={`titulo-fim-${id}`} type="date" value={vencimento} min={inicio} onChange={(e) => setVencimento(e.target.value)} className="input-field" />
        </div>
      </div>
      <Interruptor
        rotulo="Isento de imposto de renda"
        descricao="LCI, LCA, CRI, CRA e debênture incentivada"
        ligado={isento}
        onChange={setIsento}
      />
      {erro && <p role="alert" className="text-sm text-error">{erro}</p>}
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onCancelar} className="btn-ghost min-h-[44px]">Cancelar</button>
        <button type="submit" disabled={salvando} className="btn-primary min-h-[44px]">{salvando ? 'Salvando…' : 'Salvar título'}</button>
      </div>
    </form>
  )
}

export default FormTitulo
