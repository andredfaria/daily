import React, { useState } from 'react'
import type { OrcamentoCategoria } from '../../types'
import { infoCategoria, type CategoriaGasto } from '../../utils/categoriasGasto'
import { formatBRL } from '../../utils/format'
import { formatNumericInput, parseNumericInput } from '../../utils/numberInput'
import { corDoOrcamento, textoOrcamento } from '../../utils/planejamento'
import BarraProgresso from '../ui/BarraProgresso'
import BotaoIcone from '../ui/BotaoIcone'
import NumberField from '../ui/NumberField'
import SeletorCategoria from './SeletorCategoria'

interface Props {
  orcamentos: OrcamentoCategoria[]
  categorias: CategoriaGasto[]
  /** null tira o limite. */
  onSalvar: (categoria: string, valor: number | null) => Promise<boolean>
}

const Formulario: React.FC<{
  inicial?: OrcamentoCategoria
  categorias: CategoriaGasto[]
  onSalvar: (categoria: string, valor: number) => Promise<boolean>
  onCancelar: () => void
}> = ({ inicial, categorias, onSalvar, onCancelar }) => {
  const [categoria, setCategoria] = useState(inicial?.category ?? categorias.find((c) => !c.oculta)?.key ?? '')
  const [valor, setValor] = useState(inicial ? formatNumericInput(inicial.limite, 2, { padDecimals: true }) : '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    const limite = parseNumericInput(valor)
    if (limite === null || limite <= 0) return setErro('Informe o limite do mês.')
    setErro(null)
    setSalvando(true)
    if (await onSalvar(categoria, limite)) onCancelar()
    else setSalvando(false)
  }

  return (
    <form
      onSubmit={salvar}
      onKeyDown={(e) => e.key === 'Escape' && onCancelar()}
      className="space-y-4 rounded-xl bg-surface-container/40 p-4"
      aria-label={inicial ? `Editar limite de ${infoCategoria(inicial.category, categorias).nome}` : 'Novo limite por categoria'}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {!inicial && (
          <SeletorCategoria id="limite-categoria" valor={categoria} onChange={setCategoria} categorias={categorias} />
        )}
        <NumberField label="Limite por mês" mode="currency" min={0} prefix="R$" placeholder="0,00" value={valor} onChange={setValor} autoFocus={!!inicial} />
      </div>
      {erro && <p role="alert" className="text-xs text-error">{erro}</p>}
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onCancelar} className="btn-ghost min-h-[44px]">Cancelar</button>
        <button type="submit" disabled={salvando} className="btn-primary min-h-[44px]">{salvando ? 'Salvando…' : 'Salvar limite'}</button>
      </div>
    </form>
  )
}

/** Limite mensal de cada categoria, com o que já foi gasto no mês aberto. */
const OrcamentoCategorias: React.FC<Props> = ({ orcamentos, categorias, onSalvar }) => {
  const [form, setForm] = useState<string | null>(null) // 'novo' ou a chave em edição
  const semLimite = categorias.filter((c) => !orcamentos.some((o) => o.category === c.key))

  return (
    <section className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-on-surface">Limites por categoria</h2>
          <p className="text-xs text-on-surface-variant">
            Valem para todo mês. Você recebe um aviso no WhatsApp ao chegar em 80% e em 100%.
          </p>
        </div>
        {form === null && semLimite.length > 0 && (
          <BotaoIcone icone="add" rotulo="Novo limite por categoria" onClick={() => setForm('novo')} />
        )}
      </div>

      {form === 'novo' && (
        <Formulario categorias={semLimite} onSalvar={onSalvar} onCancelar={() => setForm(null)} />
      )}

      {orcamentos.length === 0 && form === null && (
        <p className="text-sm text-on-surface-variant">Nenhum limite definido ainda.</p>
      )}

      <ul className="space-y-4">
        {orcamentos.map((o) => {
          const info = infoCategoria(o.category, categorias)
          if (form === o.category) {
            return (
              <li key={o.category}>
                <Formulario inicial={o} categorias={categorias} onSalvar={onSalvar} onCancelar={() => setForm(null)} />
              </li>
            )
          }
          return (
            <li key={o.category} className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-icone-md text-on-surface-variant" aria-hidden="true">{info.icone}</span>
                <span className="flex-1 min-w-0 text-sm font-medium text-on-surface truncate">{info.nome}</span>
                <span className="text-right">
                  <span className={`block text-sm font-semibold tabular-nums ${o.pct >= 100 ? 'text-error' : 'text-on-surface'}`}>{formatBRL(o.gasto)}</span>
                  <span className="block text-xs text-on-surface-variant tabular-nums">de {formatBRL(o.limite)}</span>
                </span>
                <BotaoIcone icone="edit" rotulo={`Editar limite de ${info.nome}`} onClick={() => setForm(o.category)} />
                <BotaoIcone icone="close" rotulo={`Tirar limite de ${info.nome}`} perigo className="-ml-2" onClick={() => onSalvar(o.category, null)} />
              </div>
              <BarraProgresso pct={o.pct} rotulo={`Limite de ${info.nome} usado`} cor={corDoOrcamento(o.pct)} />
              <p className={`text-xs tabular-nums ${o.pct >= 100 ? 'text-error' : 'text-on-surface-variant'}`}>{o.pct}% · {textoOrcamento(o)}</p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export default OrcamentoCategorias
