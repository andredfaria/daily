import React, { useState } from 'react'
import type { DadosResgate } from '../../api/investimentos'
import type { TituloRendaFixa } from '../../types'
import { hojeLocal } from '../../utils/datas'
import { formatBRL } from '../../utils/format'
import { formatNumericInput, parseNumericInput } from '../../utils/numberInput'
import NumberField from '../ui/NumberField'
import Painel from '../ui/Painel'
import Segmentado from '../ui/Segmentado'

interface Props {
  titulo: TituloRendaFixa
  onResgatar: (dados: DadosResgate) => Promise<boolean>
  onFechar: () => void
}

const ResgatarTitulo: React.FC<Props> = ({ titulo, onResgatar, onFechar }) => {
  const bruto = titulo.hoje?.bruto ?? null
  const cheio = bruto === null ? '' : formatNumericInput(bruto, 2, { padDecimals: true })
  const [quanto, setQuanto] = useState<'tudo' | 'parte'>('tudo')
  const [valor, setValor] = useState(cheio)
  const [data, setData] = useState(hojeLocal())
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    const v = parseNumericInput(valor)
    if (v === null || v <= 0) return setErro('Informe o valor resgatado.')
    if (!data) return setErro('Informe o dia do resgate.')
    setErro(null)
    setSalvando(true)
    if (await onResgatar({ data, valor: v, tudo: quanto === 'tudo' })) onFechar()
    else setSalvando(false)
  }

  return (
    <Painel titulo={`Resgatar ${titulo.nome}`} subtitulo={bruto === null ? undefined : `Vale ${formatBRL(bruto)} hoje, antes do imposto`} onFechar={onFechar}>
      <form onSubmit={salvar} className="space-y-4">
        <Segmentado
          rotulo="Quanto resgatar"
          opcoes={[{ value: 'tudo', label: 'Tudo' }, { value: 'parte', label: 'Uma parte' }]}
          valor={quanto}
          onChange={(q) => { setQuanto(q); setValor(q === 'tudo' ? cheio : '') }}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <NumberField
            label="Valor bruto" mode="currency" min={0} prefix="R$" placeholder="0,00" value={valor} onChange={setValor}
            hint="Antes do imposto, como no extrato"
          />
          <div>
            <label className="label" htmlFor="resgate-dia">Dia</label>
            <input id="resgate-dia" type="date" value={data} min={titulo.inicio} max={hojeLocal()} onChange={(e) => setData(e.target.value)} className="input-field" />
          </div>
        </div>
        {quanto === 'parte' && <p className="text-sm text-on-surface-variant">O restante continua rendendo com a mesma data e taxa.</p>}
        {erro && <p role="alert" className="text-sm text-error">{erro}</p>}
        <div className="flex gap-2 justify-end">
          <button type="button" onClick={onFechar} className="btn-ghost min-h-[44px]">Cancelar</button>
          <button type="submit" disabled={salvando} className="btn-primary min-h-[44px]">{salvando ? 'Salvando…' : 'Registrar resgate'}</button>
        </div>
      </form>
    </Painel>
  )
}

export default ResgatarTitulo
