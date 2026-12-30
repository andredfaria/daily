import React, { useCallback, useEffect, useRef, useState } from 'react'
import { investimentosApi } from '../../api/investimentos'
import { useToast } from '../../context/ToastContext'
import type { AssetWithQuote, OperacaoAtivo, OperacoesAtivoResponse, TipoOperacao } from '../../types'
import { hojeLocal } from '../../utils/datas'
import { erroDaApi } from '../../utils/erros'
import { formatBRL, formatDate, formatPreco, formatQuantidade } from '../../utils/format'
import { formatNumericInput, parseNumericInput } from '../../utils/numberInput'
import AvisoErro from '../ui/AvisoErro'
import BotaoIcone from '../ui/BotaoIcone'
import NumberField from '../ui/NumberField'
import Painel from '../ui/Painel'
import Segmentado from '../ui/Segmentado'
import { SkeletonRow } from '../ui/Skeleton'

interface Props {
  ativo: AssetWithQuote
  onFechar: () => void
  /** A quantidade e o preço médio do ativo mudaram. */
  onMudou: () => void
}

interface Form {
  tipo: TipoOperacao
  data: string
  quantidade: string
  preco: string
  custos: string
}

const formVazio = (tipo: TipoOperacao = 'compra'): Form => ({ tipo, data: hojeLocal(), quantidade: '', preco: '', custos: '' })

const ROTULO: Record<TipoOperacao, string> = { compra: 'Compra', venda: 'Venda', posicao: 'Posição informada' }
const ICONE: Record<TipoOperacao, string> = { compra: 'add', venda: 'remove', posicao: 'flag' }

/** Compras e vendas de um ativo. A quantidade e o preço médio saem daqui. */
const OperacoesAtivo: React.FC<Props> = ({ ativo, onFechar, onMudou }) => {
  const { success, error: showError } = useToast()
  const [dados, setDados] = useState<OperacoesAtivoResponse | null>(null)
  const [erro, setErro] = useState(false)
  const [form, setForm] = useState<Form>(formVazio())
  const [editando, setEditando] = useState<string | null>(null)
  const [erroForm, setErroForm] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const formulario = useRef<HTMLFormElement>(null)

  const carregar = useCallback(async () => {
    setErro(false)
    try {
      setDados(await investimentosApi.operacoes(ativo.id))
    } catch {
      setErro(true)
    }
  }, [ativo.id])
  useEffect(() => { carregar() }, [carregar])

  const mudar = (campos: Partial<Form>) => setForm((f) => ({ ...f, ...campos }))

  const editar = (o: OperacaoAtivo) => {
    setEditando(o.id)
    setErroForm(null)
    setForm({
      tipo: o.tipo,
      data: o.data,
      quantidade: formatNumericInput(o.quantidade, 8),
      preco: formatNumericInput(o.preco, 8),
      custos: o.custos > 0 ? formatNumericInput(o.custos, 2, { padDecimals: true }) : '',
    })
    formulario.current?.scrollIntoView({ block: 'nearest' })
  }

  const limpar = () => {
    setEditando(null)
    setErroForm(null)
    setForm(formVazio())
  }

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    const quantidade = parseNumericInput(form.quantidade)
    const preco = parseNumericInput(form.preco)
    if (!form.data) return setErroForm('Informe o dia.')
    if (quantidade === null || (quantidade <= 0 && form.tipo !== 'posicao')) return setErroForm('Informe a quantidade.')
    if (preco === null) return setErroForm('Informe o preço de cada unidade.')
    setErroForm(null)
    setSalvando(true)
    const operacao = { tipo: form.tipo, data: form.data, quantidade, preco, custos: parseNumericInput(form.custos) ?? 0 }
    try {
      if (editando) await investimentosApi.editarOperacao(editando, operacao)
      else await investimentosApi.criarOperacao(ativo.id, operacao)
      success(editando ? 'Operação corrigida.' : `${ROTULO[form.tipo]} registrada.`)
      limpar()
      await carregar()
      onMudou()
    } catch (err) {
      setErroForm(erroDaApi(err, 'Não consegui salvar a operação.'))
    } finally {
      setSalvando(false)
    }
  }

  const apagar = async (o: OperacaoAtivo) => {
    try {
      await investimentosApi.apagarOperacao(o.id)
      if (editando === o.id) limpar()
      await carregar()
      onMudou()
      // Volta igual, só que como operação nova: a ordem no dia não muda a conta.
      success(`${ROTULO[o.tipo]} excluída.`, o.tipo === 'posicao' ? undefined : {
        rotulo: 'Desfazer',
        onClick: async () => {
          try {
            await investimentosApi.criarOperacao(ativo.id, {
              tipo: o.tipo, data: o.data, quantidade: o.quantidade, preco: o.preco, custos: o.custos,
            })
            await carregar()
            onMudou()
          } catch (err) {
            showError(erroDaApi(err, 'Não consegui desfazer.'))
          }
        },
      })
    } catch (err) {
      showError(erroDaApi(err, 'Não consegui excluir a operação.'))
    }
  }

  const posicao = dados?.posicao
  const subtitulo = !posicao
    ? ativo.short_name
    : posicao.quantidade > 0
      ? `${formatQuantidade(posicao.quantidade)} un. · preço médio ${formatPreco(posicao.preco_medio)}`
      : 'Sem posição hoje'

  return (
    <Painel titulo={ativo.ticker} subtitulo={subtitulo} onFechar={onFechar}>
      <form ref={formulario} onSubmit={salvar} className="space-y-4" aria-label={editando ? 'Corrigir operação' : 'Nova operação'}>
        {form.tipo === 'posicao' ? (
          <p className="text-sm text-on-surface-variant">
            Posição informada no cadastro. O que veio antes deste dia não entra na conta.
          </p>
        ) : (
          <Segmentado
            rotulo="Tipo da operação"
            opcoes={[{ value: 'compra', label: 'Compra' }, { value: 'venda', label: 'Venda' }]}
            valor={form.tipo}
            onChange={(tipo) => mudar({ tipo })}
          />
        )}
        <div className="grid grid-cols-2 gap-4">
          <NumberField label="Quantidade" mode="decimal" min={0} placeholder="0" value={form.quantidade} onChange={(quantidade) => mudar({ quantidade })} />
          <NumberField
            label={form.tipo === 'posicao' ? 'Preço médio' : 'Preço por unidade'}
            mode="decimal" min={0} prefix="R$" placeholder="0,00" value={form.preco} onChange={(preco) => mudar({ preco })}
          />
          <div>
            <label className="label" htmlFor="operacao-dia">Dia</label>
            <input id="operacao-dia" type="date" value={form.data} max={hojeLocal()} onChange={(e) => mudar({ data: e.target.value })} className="input-field" />
          </div>
          {form.tipo !== 'posicao' && (
            <NumberField label="Taxas (opcional)" mode="currency" min={0} prefix="R$" placeholder="0,00" value={form.custos} onChange={(custos) => mudar({ custos })} />
          )}
        </div>
        {erroForm && <p role="alert" className="text-sm text-error">{erroForm}</p>}
        <div className="flex gap-2 justify-end">
          {editando && <button type="button" onClick={limpar} className="btn-ghost min-h-[44px]">Cancelar</button>}
          <button type="submit" disabled={salvando} className="btn-primary min-h-[44px]">
            {salvando ? 'Salvando…' : editando ? 'Salvar correção' : form.tipo === 'venda' ? 'Registrar venda' : 'Registrar compra'}
          </button>
        </div>
      </form>

      <h3 className="text-base font-semibold text-on-surface mt-6 mb-1">Histórico</h3>
      {erro ? (
        <AvisoErro texto="Não foi possível carregar o histórico." onTentar={carregar} />
      ) : !dados ? (
        <SkeletonRow />
      ) : dados.operacoes.length === 0 ? (
        <p className="text-sm text-on-surface-variant py-2">Nenhuma compra ou venda registrada.</p>
      ) : (
        <ul className="divide-y divide-outline-variant/30">
          {dados.operacoes.map((o) => {
            const nome = `${ROTULO[o.tipo].toLowerCase()} de ${formatDate(o.data, 'dd/MM/yy')}`
            return (
              <li key={o.id} className="flex items-center gap-4 py-2">
                <span className="w-9 h-9 shrink-0 rounded-xl bg-surface-container-high text-on-surface-variant flex items-center justify-center">
                  <span className="material-symbols-outlined text-icone-md" aria-hidden="true">{ICONE[o.tipo]}</span>
                </span>
                <span className="flex-1 min-w-0 text-sm tabular-nums">
                  <span className="block text-on-surface">
                    {o.tipo === 'posicao' ? 'Posição' : ROTULO[o.tipo]} de {formatQuantidade(o.quantidade)} a {formatPreco(o.preco)}
                  </span>
                  <span className="block text-xs text-on-surface-variant">
                    {formatDate(o.data, 'dd/MM/yy')}
                    {o.custos > 0 && ` · taxas ${formatBRL(o.custos)}`}
                    {o.day_trade && ' · day trade'}
                    {o.resultado !== null && (
                      <span className={o.resultado < 0 ? 'text-error' : 'text-tertiary'}>
                        {' · '}{o.resultado < 0 ? 'prejuízo' : 'lucro'} de {formatBRL(Math.abs(o.resultado))}
                      </span>
                    )}
                  </span>
                </span>
                <span className="flex -mr-2">
                  <BotaoIcone icone="edit" rotulo={`Corrigir ${nome}`} onClick={() => editar(o)} />
                  <BotaoIcone icone="delete" rotulo={`Excluir ${nome}`} perigo className="-ml-2" onClick={() => apagar(o)} />
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </Painel>
  )
}

export default OperacoesAtivo
