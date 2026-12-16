import React, { useState } from 'react'
import { formatBRL, formatDate } from '../../utils/format'
import { formatNumericInput, parseNumericInput } from '../../utils/numberInput'
import { infoCategoria, type CategoriaGasto } from '../../utils/categoriasGasto'
import { comprasDoMes, resumoCompras } from '../../utils/compras'
import type { Expense } from '../../types'
import type { DadosGasto } from '../../api/expenses'
import NumberField from '../ui/NumberField'
import Modal from '../ui/Modal'
import SeletorCategoria from './SeletorCategoria'

interface Props {
  /** Gastos do mês aberto — aqui só os kind = 'purchase' são exibidos. */
  gastos: Expense[]
  categorias: CategoriaGasto[]
  hoje: string
  /** id = null cria; com id edita (o PATCH é parcial, preserva o que não vem). */
  onSalvar: (id: string | null, dados: DadosGasto) => Promise<boolean>
  onApagar: (id: string) => Promise<boolean>
}

const MAX_LINK = 500
const MAX_NOTES = 255

/** O link precisa ser endereço web para o botão "abrir" fazer sentido. */
const linkValido = (url: string): boolean => {
  try {
    const p = new URL(url)
    return p.protocol === 'http:' || p.protocol === 'https:'
  } catch {
    return false
  }
}

interface FormProps {
  inicial?: Expense
  categorias: CategoriaGasto[]
  hoje: string
  onSalvar: (id: string | null, dados: DadosGasto) => Promise<boolean>
  onCancelar?: () => void
}

/** Formulário de compra (novo ou edição no lugar); Esc cancela a edição. */
const FormCompra: React.FC<FormProps> = ({ inicial, categorias, hoje, onSalvar, onCancelar }) => {
  const [nome, setNome] = useState(inicial?.description ?? '')
  const [link, setLink] = useState(inicial?.product_url ?? '')
  const [valor, setValor] = useState(inicial ? formatNumericInput(inicial.amount, 2, { padDecimals: true }) : '')
  const [dia, setDia] = useState(inicial?.spent_on ?? hoje)
  const [categoria, setCategoria] = useState(inicial ? infoCategoria(inicial.category, categorias).key : '')
  const [obs, setObs] = useState(inicial?.notes ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const id = inicial?.id ?? 'nova'

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    const amount = parseNumericInput(valor)
    if (!nome.trim()) return setErro('Informe o que foi a compra.')
    if (amount === null || amount <= 0) return setErro('Informe o valor da compra.')
    const url = link.trim()
    if (url && !linkValido(url)) return setErro('O link precisa ser um endereço começando com http:// ou https://')
    if (url.length > MAX_LINK) return setErro(`O link deve ter no máximo ${MAX_LINK} caracteres.`)
    if (obs.trim().length > MAX_NOTES) return setErro(`As observações devem ter no máximo ${MAX_NOTES} caracteres.`)
    setErro(null)
    setSalvando(true)
    const ok = await onSalvar(inicial?.id ?? null, {
      amount,
      description: nome.trim(),
      category: categoria || undefined,
      spent_on: dia,
      product_url: url || null,
      notes: obs.trim() || null,
    })
    if (ok) {
      // Edição fecha o formulário; novo limpa para a próxima compra.
      if (inicial) onCancelar?.()
      else {
        setNome('')
        setLink('')
        setValor('')
        setDia(hoje)
        setCategoria('')
        setObs('')
      }
    }
    setSalvando(false)
  }

  return (
    <form
      onSubmit={salvar}
      onKeyDown={(e) => e.key === 'Escape' && onCancelar?.()}
      className={inicial ? 'space-y-3 bg-surface-container/40 p-4' : 'space-y-4'}
      aria-label={inicial ? `Editar compra ${inicial.description}` : 'Nova compra'}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor={`compra-nome-${id}`}>Produto *</label>
          <input
            id={`compra-nome-${id}`}
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            maxLength={120}
            placeholder="Fone, teclado, curso…"
            autoFocus={!!inicial}
            className="input-field"
          />
        </div>
        <NumberField
          label="Valor"
          required
          mode="currency"
          min={0}
          prefix="R$"
          placeholder="0,00"
          value={valor}
          onChange={setValor}
        />
        <div>
          <label className="label" htmlFor={`compra-link-${id}`}>Link do produto</label>
          <input
            id={`compra-link-${id}`}
            type="url"
            inputMode="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            maxLength={MAX_LINK}
            placeholder="https://…"
            className="input-field"
          />
        </div>
        <div>
          <label className="label" htmlFor={`compra-dia-${id}`}>Dia</label>
          <input
            id={`compra-dia-${id}`}
            type="date"
            value={dia}
            max={hoje}
            onChange={(e) => setDia(e.target.value)}
            className="input-field"
          />
        </div>
        <SeletorCategoria id={`compra-cat-${id}`} valor={categoria} onChange={setCategoria} categorias={categorias} automatica />
        <div>
          <label className="label" htmlFor={`compra-obs-${id}`}>Observações</label>
          <input
            id={`compra-obs-${id}`}
            value={obs}
            onChange={(e) => setObs(e.target.value)}
            maxLength={MAX_NOTES}
            placeholder="Tamanho, cor, garantia…"
            className="input-field"
          />
        </div>
      </div>
      {erro && <p className="text-xs text-error">{erro}</p>}
      <div className="flex gap-2 justify-end">
        {onCancelar && (
          <button type="button" onClick={onCancelar} className="btn-ghost min-h-[44px]">Cancelar</button>
        )}
        <button type="submit" disabled={salvando} className="btn-primary min-h-[44px]">
          {salvando ? 'Salvando…' : inicial ? 'Salvar' : 'Salvar compra'}
        </button>
      </div>
    </form>
  )
}

/** Aba Compras: compras do mês (gastos com kind = 'purchase'), com link e observações. */
const ComprasGastos: React.FC<Props> = ({ gastos, categorias, hoje, onSalvar, onApagar }) => {
  const [editando, setEditando] = useState<string | null>(null)
  const [apagar, setApagar] = useState<Expense | null>(null)
  const [apagando, setApagando] = useState(false)

  const compras = comprasDoMes(gastos)
  const { subtotal } = resumoCompras(compras)

  const confirmarApagar = async () => {
    if (!apagar) return
    setApagando(true)
    const ok = await onApagar(apagar.id)
    if (ok) setApagar(null)
    setApagando(false)
  }

  if (compras.length === 0) {
    return (
      <section className="glass-card rounded-2xl border border-outline-variant/50 p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-on-surface">Compras</h2>
          <p className="text-xs text-on-surface-variant">
            Compras com link do produto — entram no total do mês e aparecem no Dia a dia.
          </p>
        </div>
        <FormCompra categorias={categorias} hoje={hoje} onSalvar={onSalvar} />
      </section>
    )
  }

  return (
    <section className="glass-card rounded-2xl border border-outline-variant/50 p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-on-surface">Compras</h2>
          <p className="text-xs text-on-surface-variant">
            {compras.length === 1 ? '1 compra' : `${compras.length} compras`} neste mês · entram no total e no Dia a dia.
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-primary/15 text-primary text-xs font-semibold tabular-nums shrink-0">
          {formatBRL(subtotal)}
        </span>
      </div>

      <FormCompra categorias={categorias} hoje={hoje} onSalvar={onSalvar} />

      <ul className="divide-y divide-outline-variant/30">
        {compras.map((c) => editando === c.id ? (
          <li key={c.id} className="pt-4">
            <FormCompra
              inicial={c}
              categorias={categorias}
              hoje={hoje}
              onSalvar={onSalvar}
              onCancelar={() => setEditando(null)}
            />
          </li>
        ) : (
          <li key={c.id} className="flex items-start gap-3 py-3">
            <span className="w-9 h-9 shrink-0 rounded-xl bg-primary/15 text-primary flex items-center justify-center mt-0.5">
              <span className="material-symbols-outlined text-lg">shopping_bag</span>
            </span>
            <span className="flex-1 min-w-0 space-y-0.5">
              <span className="flex items-center gap-2">
                <span className="text-sm text-on-surface truncate">{c.description}</span>
                <span className="text-sm font-semibold text-on-surface tabular-nums shrink-0">{formatBRL(c.amount)}</span>
              </span>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-on-surface-variant">
                <span>{formatDate(c.spent_on, 'dd/MM')}</span>
                <span>·</span>
                <span>{infoCategoria(c.category, categorias).nome}</span>
                {c.product_url && (
                  <>
                    <span>·</span>
                    <a
                      href={c.product_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 text-primary hover:text-primary/80 font-medium"
                    >
                      <span className="material-symbols-outlined text-base" aria-hidden="true">open_in_new</span>
                      Abrir produto
                    </a>
                  </>
                )}
              </span>
              {c.notes && <span className="block text-xs text-on-surface-variant">{c.notes}</span>}
            </span>
            <button
              onClick={() => setEditando(c.id)}
              className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg hover:bg-surface-container-high text-on-surface-variant hover:text-primary cursor-pointer"
              aria-label={`Editar compra ${c.description}`}
            >
              <span className="material-symbols-outlined text-base">edit</span>
            </button>
            <button
              onClick={() => setApagar(c)}
              className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg hover:bg-surface-container-high text-on-surface-variant hover:text-error cursor-pointer"
              aria-label={`Excluir compra ${c.description}`}
            >
              <span className="material-symbols-outlined text-base">delete</span>
            </button>
          </li>
        ))}
      </ul>

      <Modal
        isOpen={!!apagar}
        onClose={() => setApagar(null)}
        onConfirm={confirmarApagar}
        title="Excluir compra"
        description={`Excluir "${apagar?.description}" de ${apagar ? formatBRL(apagar.amount) : ''}? O gasto sai do total do mês.`}
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
        variant="danger"
        loading={apagando}
      />
    </section>
  )
}

export default ComprasGastos
