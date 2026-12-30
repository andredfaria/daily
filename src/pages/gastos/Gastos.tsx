import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import TabNav from '../../components/ui/TabNav'
import { expensesApi, type DadosGasto } from '../../api/expenses'
import { planejamentoApi } from '../../api/planejamento'
import type { Expense, OrcamentoCategoria } from '../../types'
import { formatBRL, formatDate } from '../../utils/format'
import { formatNumericInput, parseNumericInput } from '../../utils/numberInput'
import NumberField from '../../components/ui/NumberField'
import SeletorMes from '../../components/ui/SeletorMes'
import { SkeletonCard } from '../../components/ui/Skeleton'
import { useToast } from '../../context/ToastContext'
import { useAuth } from '../../context/AuthContext'
import { infoCategoria, type CategoriaGasto } from '../../utils/categoriasGasto'
import GerenciarCategorias from '../../components/contas/GerenciarCategorias'
import SeletorCategoria from '../../components/contas/SeletorCategoria'
import ComprasGastos from '../../components/contas/ComprasGastos'
import { useCategorias, definirCategorias } from '../../hooks/useCategorias'
import DiaADiaGastos from '../../components/contas/DiaADiaGastos'
import { resumoDiario } from '../../utils/gastosDiarios'
import PorCategoriaGastos from '../../components/contas/PorCategoriaGastos'
import { CORES_CATEGORIA, resumoPorCategoria } from '../../utils/gastosCategorias'
import FinsDeSemanaGastos from '../../components/contas/FinsDeSemanaGastos'
import { blocosRecentes, finsDeSemanaDoMes, inicioBuscaRecentes } from '../../utils/gastosFimDeSemana'
import MetasPeriodoGastos from '../../components/contas/MetasPeriodoGastos'
import { expenseGoalsApi, type DadosMetaPeriodo, type DadosMetaSemanal } from '../../api/expenseGoals'
import type { MetaPeriodo } from '../../utils/metasPeriodo'
import { resumoPeriodo, validarPeriodo, type Periodo } from '../../utils/periodoGastos'
import FiltroPeriodoGastos, { duracaoPeriodo, rotuloPeriodo } from '../../components/contas/FiltroPeriodoGastos'
import PeriodoGastos from '../../components/contas/PeriodoGastos'
import MetasAgoraGastos from '../../components/contas/MetasAgoraGastos'
import OrcamentoCategorias from '../../components/contas/OrcamentoCategorias'
import { hojeLocal, somarMeses } from '../../utils/datas'
import { erroDaApi } from '../../utils/erros'
import { Destaque } from '../../components/ui/Destaque'
import { comprasDoMes, resumoCompras } from '../../utils/compras'

/** Total do mês contra o limite de gastos — separado do limite das contas. */
const LimiteGastos: React.FC<{ total: number; limite: number | null }> = ({ total, limite }) => {
  if (limite === null) {
    return (
      <Link to="/configuracoes" className="inline-flex items-center min-h-[44px] -my-4 text-xs text-primary hover:text-primary/80 font-medium">
        Definir limite mensal de gastos →
      </Link>
    )
  }
  const estourou = total > limite
  const pct = limite > 0 ? Math.min(100, Math.round((total / limite) * 100)) : 100
  return (
    <div className="space-y-2">
      <div
        className="h-2 rounded-full bg-surface-container overflow-hidden"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Limite de gastos usado"
      >
        <div className={`h-full rounded-full ${estourou ? 'bg-error' : 'bg-primary'}`} style={{ width: `${pct}%` }} />
      </div>
      <p className={`text-xs tabular-nums ${estourou ? 'text-error' : 'text-on-surface-variant'}`}>
        {estourou
          ? `${formatBRL(total - limite)} acima do limite de ${formatBRL(limite)}`
          : `${formatBRL(limite - total)} restantes do limite de ${formatBRL(limite)}`}
      </p>
    </div>
  )
}

/** Agrupa por dia mantendo a ordem da API (mais recente primeiro). */
function porDia(gastos: Expense[]): Array<{ dia: string; itens: Expense[] }> {
  const grupos: Array<{ dia: string; itens: Expense[] }> = []
  for (const g of gastos) {
    const ultimo = grupos[grupos.length - 1]
    if (ultimo?.dia === g.spent_on) ultimo.itens.push(g)
    else grupos.push({ dia: g.spent_on, itens: [g] })
  }
  return grupos
}

/** Total por categoria, do maior para o menor. Chave de categoria apagada soma em "outro". */
function totaisPorCategoria(gastos: Expense[], categorias: CategoriaGasto[]): Array<{ categoria: string; total: number }> {
  const mapa = new Map<string, number>()
  for (const g of gastos) {
    const key = infoCategoria(g.category, categorias).key
    mapa.set(key, (mapa.get(key) ?? 0) + g.amount)
  }
  return [...mapa.entries()]
    .map(([categoria, total]) => ({ categoria, total: Math.round(total * 100) / 100 }))
    .sort((a, b) => b.total - a.total)
}

interface EdicaoProps {
  gasto: Expense
  categorias: CategoriaGasto[]
  onSalvar: (dados: DadosGasto) => Promise<boolean>
  onCancelar: () => void
}

/** A linha vira formulário no lugar; Esc cancela. */
const EdicaoGasto: React.FC<EdicaoProps> = ({ gasto, categorias, onSalvar, onCancelar }) => {
  const [valor, setValor] = useState(formatNumericInput(gasto.amount, 2, { padDecimals: true }))
  const [descricao, setDescricao] = useState(gasto.description)
  const [categoria, setCategoria] = useState(infoCategoria(gasto.category, categorias).key)
  const [dia, setDia] = useState(gasto.spent_on)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    const amount = parseNumericInput(valor)
    if (amount === null || amount <= 0) return setErro('Informe o valor.')
    if (!descricao.trim()) return setErro('Informe o que foi o gasto.')
    setSalvando(true)
    const ok = await onSalvar({ amount, description: descricao.trim(), category: categoria || undefined, spent_on: dia })
    if (!ok) setSalvando(false)
  }

  return (
    <li className="p-4 bg-surface-container/40">
      <form
        onSubmit={salvar}
        onKeyDown={(e) => e.key === 'Escape' && onCancelar()}
        className="space-y-4"
        aria-label={`Editar gasto ${gasto.description}`}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <NumberField label="Valor" mode="currency" min={0} prefix="R$" value={valor} onChange={setValor} />
          <div>
            <label className="label" htmlFor={`desc-${gasto.id}`}>O que foi</label>
            <input
              id={`desc-${gasto.id}`}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              maxLength={120}
              autoFocus
              className="input-field"
            />
          </div>
          <SeletorCategoria id={`cat-${gasto.id}`} valor={categoria} onChange={setCategoria} categorias={categorias} />
          <div>
            <label className="label" htmlFor={`dia-${gasto.id}`}>Dia</label>
            <input
              id={`dia-${gasto.id}`}
              type="date"
              value={dia}
              max={hojeLocal()}
              onChange={(e) => setDia(e.target.value)}
              className="input-field"
            />
          </div>
        </div>
        {erro && <p className="text-xs text-error">{erro}</p>}
        <div className="flex gap-2 justify-end">
          <button type="button" onClick={onCancelar} className="btn-ghost min-h-[44px]">Cancelar</button>
          <button type="submit" disabled={salvando} className="btn-primary min-h-[44px]">
            {salvando ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </form>
    </li>
  )
}

const ABAS = ['dia-a-dia', 'compras', 'metas'] as const

const Gastos: React.FC = () => {
  const { aba } = useParams()
  // Filtro "de … até" fica na URL (?de=&ate=): sobrevive a recarregar e dá para voltar.
  const [params, setParams] = useSearchParams()
  const de = params.get('de') ?? ''
  const ate = params.get('ate') ?? ''
  const periodo: Periodo | null = validarPeriodo(de, ate) === null ? { inicio: de, fim: ate } : null
  const [escolhendoPeriodo, setEscolhendoPeriodo] = useState(false)
  // Gastos do período filtrado (pode atravessar meses); só com filtro ativo.
  const [gastosPeriodo, setGastosPeriodo] = useState<Expense[]>([])
  // Últimas semanas da meta recorrente, sem o recorte do mês; null se não carregou.
  const [recentes, setRecentes] = useState<Expense[] | null>(null)
  const mesAtual = hojeLocal().slice(0, 7)
  const [mes, setMes] = useState(mesAtual)
  const [gastos, setGastos] = useState<Expense[]>([])
  // Mês anterior, só para a comparação por categoria; null se não carregou.
  const [anteriores, setAnteriores] = useState<Expense[] | null>(null)
  // Mês seguinte, só para o fim de semana que termina nele (meses passados).
  const [seguintes, setSeguintes] = useState<Expense[]>([])
  // Metas por período não dependem do mês aberto; null enquanto não carregou (ou falhou).
  const [metas, setMetas] = useState<MetaPeriodo[] | null>(null)
  // Limites por categoria com o gasto do mês aberto; null se não carregou.
  const [orcamentos, setOrcamentos] = useState<OrcamentoCategoria[] | null>(null)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)

  const [valor, setValor] = useState('')
  const [descricao, setDescricao] = useState('')
  const [categoria, setCategoria] = useState('')
  const [dia, setDia] = useState(hojeLocal())
  const [filtro, setFiltro] = useState<string | null>(null)
  const [diaFiltro, setDiaFiltro] = useState<string | null>(null)
  const categorias = useCategorias()
  const [gerenciando, setGerenciando] = useState(false)
  const [salvando, setSalvando] = useState(false)

  const [editando, setEditando] = useState<string | null>(null)
  const { success, warning, error: showError } = useToast()
  const { user, refreshUser } = useAuth()
  const limiteGastos = user?.monthly_expense_budget_limit != null ? Number(user.monthly_expense_budget_limit) : null
  const metaFimDeSemana = user?.weekend_expense_goal != null ? Number(user.weekend_expense_goal) : null
  const inicioFimDeSemana = user?.weekend_goal_start_dow ?? 4
  const fimFimDeSemana = user?.weekend_goal_end_dow ?? 0

  // Falha só esconde o card; o gasto somado vem do backend, então recarrega a cada mudança de gasto.
  const carregarMetas = useCallback(() => {
    expenseGoalsApi.list().then(setMetas, () => setMetas(null))
    planejamentoApi.orcamentos(mes).then(setOrcamentos, () => setOrcamentos(null))
  }, [mes])

  const carregar = useCallback(async () => {
    setLoading(true)
    carregarMetas()
    // Falha nas semanas recentes só esconde o histórico da meta recorrente.
    const hoje = hojeLocal()
    expensesApi.periodo(inicioBuscaRecentes(hoje, inicioFimDeSemana), hoje).then((d) => setRecentes(d.gastos), () => setRecentes(null))
    const doPeriodo = de && ate && validarPeriodo(de, ate) === null
      ? expensesApi.periodo(de, ate).then((d) => d.gastos)
      : Promise.resolve([])
    // Falha no mês anterior só esconde a comparação, não a página.
    const anterior = expensesApi.list(somarMeses(mes, -1)).then((d) => d.gastos, () => null)
    const seguinte = mes < mesAtual
      ? expensesApi.list(somarMeses(mes, 1)).then((d) => d.gastos, () => [])
      : Promise.resolve([])
    try {
      const data = await expensesApi.list(mes)
      setGastos(data.gastos)
      setTotal(data.total)
      setAnteriores(await anterior)
      setSeguintes(await seguinte)
      setGastosPeriodo(await doPeriodo)
    } catch {
      showError('Erro ao carregar gastos.')
    } finally {
      setLoading(false)
    }
  }, [mes, mesAtual, de, ate, inicioFimDeSemana, showError, carregarMetas])

  useEffect(() => { carregar() }, [carregar])
  const recarregar = useRef(carregar)
  useEffect(() => { recarregar.current = carregar }, [carregar])
  // Dia escolhido no gráfico é do mês que estava aberto.
  useEffect(() => { setDiaFiltro(null) }, [mes, de, ate])

  const aplicarPeriodo = (p: Periodo | null) => {
    setEscolhendoPeriodo(false)
    setParams(p ? { de: p.inicio, ate: p.fim } : {}, { replace: false })
  }

  const categoriasMudaram = (novas: CategoriaGasto[], gastosMudaram?: boolean) => {
    definirCategorias(novas)
    // Categoria apagada leva os gastos para "outro": a lista precisa refletir.
    if (gastosMudaram) carregar()
  }

  const anotar = async (e: React.FormEvent) => {
    e.preventDefault()
    const amount = parseNumericInput(valor)
    if (amount === null || amount <= 0) return showError('Informe o valor do gasto.')
    if (!descricao.trim()) return showError('Informe o que foi o gasto.')

    setSalvando(true)
    try {
      const orcamento = await expensesApi.create({ amount, description: descricao.trim(), category: categoria || undefined, spent_on: dia })
      setValor('')
      setDescricao('')
      setCategoria('')
      if (orcamento && orcamento.pct >= 80) {
        warning(`Gasto anotado. ${infoCategoria(orcamento.category, categorias).nome}: ${orcamento.pct}% do limite do mês.`)
      } else success('Gasto anotado!')
      // Gasto lançado em outro mês: leva até ele em vez de "sumir" da lista.
      if (dia.slice(0, 7) !== mes) setMes(dia.slice(0, 7))
      else carregar()
    } catch {
      showError('Erro ao anotar gasto.')
    } finally {
      setSalvando(false)
    }
  }

  /** Gasto apagado sai do mês, do período e das semanas recentes sem recarregar. */
  const tirarDasListas = (alvo: Expense) => {
    const fora = (prev: Expense[]) => prev.filter((g) => g.id !== alvo.id)
    if (gastos.some((g) => g.id === alvo.id)) setTotal((t) => t - alvo.amount)
    setGastos(fora)
    setGastosPeriodo(fora)
    setRecentes((prev) => prev && fora(prev))
  }

  const salvarEdicao = async (id: string, dados: DadosGasto, mensagem = 'Gasto atualizado!') => {
    try {
      await expensesApi.update(id, dados)
      success(mensagem)
      setEditando(null)
      // Dia trocado pode mudar a ordem, o agrupamento ou até o mês: recarrega.
      carregar()
      return true
    } catch {
      showError('Erro ao salvar gasto.')
      return false
    }
  }

  /** Compra nova na aba Compras: é um gasto com kind = 'purchase'. */
  const anotarCompra = async (dados: DadosGasto) => {
    try {
      await expensesApi.create({ ...dados, kind: 'purchase' })
      success('Compra salva!')
      // Compra lançada em outro mês: leva até ele em vez de "sumir" da lista.
      if (dados.spent_on.slice(0, 7) !== mes) setMes(dados.spent_on.slice(0, 7))
      else carregar()
      return true
    } catch {
      showError('Erro ao salvar compra.')
      return false
    }
  }

  /** Apaga na hora, sem confirmação: o aviso traz o Desfazer por alguns segundos. */
  const apagar = async (alvo: Expense) => {
    try {
      const apagado = await expensesApi.delete(alvo.id)
      tirarDasListas(alvo)
      carregarMetas()
      success(`"${alvo.description}" foi excluído.`, {
        rotulo: 'Desfazer',
        onClick: async () => {
          try {
            await expensesApi.restaurar(apagado)
            // O mês aberto pode ter mudado desde o clique: recarrega o de agora.
            recarregar.current()
          } catch {
            showError('Não foi possível desfazer a exclusão.')
          }
        },
      })
    } catch {
      showError('Erro ao excluir gasto.')
    }
  }

  const definirOrcamento = async (chave: string, valorDoLimite: number | null) => {
    try {
      await planejamentoApi.definirOrcamento(chave, valorDoLimite)
      success(valorDoLimite === null ? 'Limite removido.' : 'Limite salvo!')
      carregarMetas()
      return true
    } catch (err) {
      showError(erroDaApi(err, 'Erro ao salvar o limite.'))
      return false
    }
  }

  const salvarMetaSemanal = async (dados: DadosMetaSemanal) => {
    try {
      await expenseGoalsApi.salvarSemanal(dados)
      await refreshUser()
      success('Meta do fim de semana salva!')
      return true
    } catch (err) {
      showError(erroDaApi(err, 'Erro ao salvar a meta.'))
      return false
    }
  }

  const criarMeta = async (dados: DadosMetaPeriodo) => {
    try {
      await expenseGoalsApi.create(dados)
      success('Meta criada!')
      carregarMetas()
      return true
    } catch (err) {
      showError(erroDaApi(err, 'Erro ao criar a meta.'))
      return false
    }
  }

  const atualizarMeta = async (id: string, dados: DadosMetaPeriodo) => {
    try {
      await expenseGoalsApi.update(id, dados)
      success('Meta atualizada!')
      carregarMetas()
      return true
    } catch (err) {
      showError(erroDaApi(err, 'Erro ao salvar a meta.'))
      return false
    }
  }

  const apagarMeta = async (id: string) => {
    try {
      await expenseGoalsApi.delete(id)
      setMetas((prev) => prev?.filter((m) => m.id !== id) ?? prev)
      success('Meta excluída.')
      return true
    } catch (err) {
      showError(erroDaApi(err, 'Erro ao excluir a meta.'))
      return false
    }
  }

  // Com período filtrado, lista e categorias vêm do período; gráfico e comparação são do mês.
  const base = periodo ? gastosPeriodo : gastos
  const totais = totaisPorCategoria(base, categorias)
  const chaveCategoria = (c: string) => infoCategoria(c, categorias).key
  const resumoCategorias = resumoPorCategoria(gastos, anteriores ?? [], chaveCategoria, mes, hojeLocal())
  // Cor pela posição no mês inteiro: o filtro não troca a cor da categoria no gráfico.
  const corCategoria = (key: string) => {
    const i = totais.findIndex((t) => t.categoria === key)
    return CORES_CATEGORIA[Math.max(i, 0) % CORES_CATEGORIA.length]
  }
  // Filtro de categoria que sumiu (mês trocado, gasto apagado) deixa de valer.
  const filtroAtivo = filtro && totais.some((t) => t.categoria === filtro) ? filtro : null
  const daCategoria = filtroAtivo ? base.filter((g) => infoCategoria(g.category, categorias).key === filtroAtivo) : base
  // Gráfico segue a categoria; o dia filtra só a lista, senão o gráfico viraria uma barra.
  const resumo = resumoDiario(daCategoria, mes, hojeLocal())
  const categoriasGrafico = totaisPorCategoria(daCategoria, categorias)
  const serieCategorias = resumo.serie.map((ponto) => {
    const porCategoria: Record<string, string | number> = { dia: ponto.dia, numero: ponto.numero }
    for (const { categoria: key } of categoriasGrafico) porCategoria[key] = 0
    for (const gasto of daCategoria) {
      if (gasto.spent_on !== ponto.dia) continue
      const key = infoCategoria(gasto.category, categorias).key
      porCategoria[key] = Number(porCategoria[key] ?? 0) + gasto.amount
    }
    return porCategoria
  })
  const diaAtivo = diaFiltro && daCategoria.some((g) => g.spent_on === diaFiltro) ? diaFiltro : null
  const visiveis = diaAtivo ? daCategoria.filter((g) => g.spent_on === diaAtivo) : daCategoria

  // Fins de semana usam o mês inteiro, sem filtro: a meta é do total.
  const finsDeSemana = finsDeSemanaDoMes([...(anteriores ?? []), ...gastos, ...seguintes], mes, hojeLocal(), metaFimDeSemana, inicioFimDeSemana, fimFimDeSemana)

  const resumoDoPeriodo = periodo ? resumoPeriodo(gastosPeriodo, periodo, hojeLocal()) : null
  const semanasRecentes = recentes
    ? blocosRecentes(recentes, hojeLocal(), metaFimDeSemana, inicioFimDeSemana, fimFimDeSemana)
    : null

  // Depois de todos os hooks: endereço de aba desconhecida volta para o dia a dia.
  if (!ABAS.includes(aba as (typeof ABAS)[number])) return <Navigate to="/gastos/dia-a-dia" replace />
  const emMetas = aba === 'metas'
  const emCompras = aba === 'compras'
  const emDiaADia = aba === 'dia-a-dia'

  return (
    <div className="space-y-6 md:space-y-8 animate-fadeIn">
      <TabNav
        tabs={[
          { to: '/gastos/dia-a-dia', label: 'Dia a dia', icon: 'receipt_long' },
          { to: '/gastos/compras', label: 'Compras', icon: 'shopping_bag' },
          { to: '/gastos/metas', label: 'Metas', icon: 'flag' },
        ]}
      />

      {/* Anotar */}
      {emDiaADia && (
        <form onSubmit={anotar} className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
              <label className="label" htmlFor="gasto-descricao">O que foi *</label>
              <input
                id="gasto-descricao"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                maxLength={120}
                placeholder="Mercado, café, farmácia…"
                className="input-field"
              />
            </div>
            <SeletorCategoria id="gasto-categoria" valor={categoria} onChange={setCategoria} categorias={categorias} automatica />
            <div>
              <label className="label" htmlFor="gasto-dia">Dia</label>
              <input
                id="gasto-dia"
                type="date"
                value={dia}
                max={hojeLocal()}
                onChange={(e) => setDia(e.target.value)}
                className="input-field"
              />
            </div>
          </div>
          <div className="flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-on-surface-variant">
              Também dá pelo WhatsApp: <code className="px-2 py-1 rounded bg-surface-container text-primary">/gasto 45 mercado</code>
              <Link to="/gastos/importar" className="flex items-center gap-1 w-fit min-h-[44px] -mb-4 font-medium text-primary hover:text-primary/80">
                <span className="material-symbols-outlined text-icone-sm" aria-hidden="true">upload_file</span>
                Importar extrato do banco
              </Link>
            </p>
            <button type="submit" disabled={salvando} className="btn-primary justify-center w-full sm:w-auto">
              <span aria-hidden="true" className="material-symbols-outlined text-icone-md">add</span>
              {salvando ? 'Anotando…' : 'Anotar gasto'}
            </button>
          </div>
        </form>
      )}

      {/* Metas que valem hoje: quem anota vê na hora quanto ainda cabe. */}
      {emDiaADia && !loading && (
        <MetasAgoraGastos
          metaSemanal={metaFimDeSemana}
          recentes={semanasRecentes}
          fimDow={fimFimDeSemana}
          limite={limiteGastos !== null && mes === mesAtual ? { total, valor: limiteGastos } : null}
          metas={metas ?? []}
          hoje={hojeLocal()}
          orcamentos={mes === mesAtual ? orcamentos ?? [] : []}
          nomeCategoria={(key) => infoCategoria(key, categorias).nome}
        />
      )}

      {emDiaADia && escolhendoPeriodo && (
        <FiltroPeriodoGastos
          hoje={hojeLocal()}
          mes={mes}
          inicial={periodo}
          onAplicar={aplicarPeriodo}
          onCancelar={() => setEscolhendoPeriodo(false)}
        />
      )}

      {/* Período filtrado ocupa o lugar do mês no dia a dia. */}
      {emDiaADia && periodo && !escolhendoPeriodo && (
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-1 min-w-0">
            <button
              onClick={() => setEscolhendoPeriodo(true)}
              className="flex items-center gap-2 min-h-[44px] px-4 rounded-xl text-sm font-semibold bg-primary/15 text-primary hover:bg-primary/25 transition-colors cursor-pointer min-w-0"
            >
              <span className="material-symbols-outlined text-icone-sm" aria-hidden="true">date_range</span>
              <span className="truncate">{rotuloPeriodo(periodo)}</span>
              <span className="text-xs font-normal whitespace-nowrap">· {duracaoPeriodo(periodo)}</span>
              <span className="sr-only">, trocar período</span>
            </button>
            <button
              onClick={() => aplicarPeriodo(null)}
              className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg hover:bg-surface-container-high text-on-surface-variant hover:text-error cursor-pointer"
              aria-label="Tirar filtro de período e voltar ao mês"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-icone-sm">close</span>
            </button>
          </div>
          <span className="shrink-0 px-2 py-1 rounded-full bg-primary/15 text-primary text-xs font-semibold tabular-nums">
            TOTAL {formatBRL(resumoDoPeriodo?.total ?? 0)}
          </span>
        </div>
      )}

      {/* Mês (vale para as três abas: limite, compras e metas são do mês aberto) */}
      {!(emDiaADia && periodo) && <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <SeletorMes mes={mes} onChange={setMes} ate={mesAtual} curto />
        <div className="flex items-center gap-1 ml-auto">
          {emDiaADia && !escolhendoPeriodo && (
            <button
              onClick={() => setEscolhendoPeriodo(true)}
              className="flex items-center justify-center gap-1 min-h-[44px] min-w-[44px] px-2 rounded-lg text-xs font-semibold text-on-surface-variant hover:text-primary hover:bg-surface-container-high cursor-pointer"
              aria-label="Filtrar por período (de um dia até outro)"
            >
              <span className="material-symbols-outlined text-icone-sm" aria-hidden="true">date_range</span>
              <span className="hidden sm:inline">Período</span>
            </button>
          )}
        </div>
        {!loading && <Destaque
          rotulo={emCompras ? 'Compras no mês' : 'Gastos no mês'}
          valor={formatBRL(emCompras ? resumoCompras(comprasDoMes(gastos)).subtotal : total)}
          className="w-full"
        />}
      </div>}
      {emMetas && (
        <>
          {loading && <SkeletonCard />}
          {!loading && <LimiteGastos total={total} limite={limiteGastos} />}

          {!loading && orcamentos !== null && (
            <OrcamentoCategorias orcamentos={orcamentos} categorias={categorias} onSalvar={definirOrcamento} />
          )}

          {!loading && (
            <FinsDeSemanaGastos
              resumo={finsDeSemana}
              meta={metaFimDeSemana}
              inicioDow={inicioFimDeSemana}
              fimDow={fimFimDeSemana}
              recentes={semanasRecentes}
              onSalvar={salvarMetaSemanal}
            />
          )}

          {!loading && metas !== null && (
            <MetasPeriodoGastos
              metas={metas}
              hoje={hojeLocal()}
              onCriar={criarMeta}
              onAtualizar={atualizarMeta}
              onApagar={apagarMeta}
            />
          )}
        </>
      )}

      {emCompras && (
        loading ? (
          <div className="space-y-4">
            {Array.from({ length: 3 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        ) : (
          <ComprasGastos
            gastos={gastos}
            categorias={categorias}
            hoje={hojeLocal()}
            onSalvar={(id, dados) => (id ? salvarEdicao(id, dados, 'Compra atualizada!') : anotarCompra(dados))}
            onApagar={apagar}
          />
        )
      )}

      {emDiaADia && (
        <>
          {/* Por categoria — tocar filtra a lista e o gráfico. */}
          {gerenciando ? (
            <GerenciarCategorias categorias={categorias} onMudou={categoriasMudaram} onFechar={() => setGerenciando(false)} />
          ) : periodo ? (
            !loading && resumoDoPeriodo && gastosPeriodo.length > 0 && (
              <PeriodoGastos
                resumo={resumoDoPeriodo}
                categorias={totais.map(({ categoria: key, total: t }) => {
                  const info = infoCategoria(key, categorias)
                  return { key, nome: info.nome, icone: info.icone, total: t, cor: corCategoria(key) }
                })}
                filtro={filtroAtivo}
                onFiltrar={setFiltro}
              />
            )
          ) : !loading && gastos.length > 0 ? (
            <PorCategoriaGastos
              resumo={resumoCategorias}
              info={(key) => infoCategoria(key, categorias)}
              cor={corCategoria}
              mesAnterior={formatDate(`${somarMeses(mes, -1)}-01`, 'MMMM')}
              diaCorte={Number(hojeLocal().slice(8, 10))}
              comparar={anteriores !== null}
              filtro={filtroAtivo}
              onFiltrar={setFiltro}
              onGerenciar={() => setGerenciando(true)}
            />
          ) : !loading && (
            <button
              onClick={() => setGerenciando(true)}
              className="flex items-center gap-2 min-h-[44px] px-4 rounded-xl text-xs font-semibold border border-dashed border-outline-variant text-on-surface-variant hover:text-primary hover:border-primary/50 transition-colors cursor-pointer"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-icone-sm">tune</span>
              Categorias
            </button>
          )}

          {!loading && !periodo && gastos.length > 0 && (
            <DiaADiaGastos
              resumo={resumo}
              categoria={filtroAtivo ? infoCategoria(filtroAtivo, categorias).nome : null}
              diaSelecionado={diaAtivo}
              onSelecionarDia={setDiaFiltro}
              categoriasData={categoriasGrafico.map(({ categoria: key, total }) => ({ key, total, nome: infoCategoria(key, categorias).nome, cor: corCategoria(key) }))}
              serieCategorias={serieCategorias}
            />
          )}

          {diaAtivo && (
            <button
              onClick={() => setDiaFiltro(null)}
              className="flex items-center gap-2 min-h-[44px] px-4 rounded-xl text-xs font-semibold bg-primary/15 text-primary hover:bg-primary/25 transition-colors cursor-pointer"
            >
              <span className="capitalize">Só {formatDate(diaAtivo, "EEEE, dd/MM")}</span>
              <span className="material-symbols-outlined text-icone-sm" aria-hidden="true">close</span>
              <span className="sr-only">— mostrar o mês inteiro</span>
            </button>
          )}

          {/* Lista */}
          {loading ? (
            <div className="space-y-4">
              {Array.from({ length: 3 }).map((_, i) => <SkeletonCard key={i} />)}
            </div>
          ) : periodo && gastosPeriodo.length === 0 ? (
            <div className="glass-card rounded-2xl border border-outline-variant/50 p-8 text-center">
              <span aria-hidden="true" className="material-symbols-outlined text-icone-xl text-on-surface-variant mb-4 block">date_range</span>
              <h2 className="text-xl font-semibold text-on-surface mb-2">Nenhum gasto de {rotuloPeriodo(periodo)}</h2>
              <button onClick={() => aplicarPeriodo(null)} className="min-h-[44px] px-4 text-sm text-primary hover:text-primary/80 font-medium cursor-pointer">
                Voltar ao mês
              </button>
            </div>
          ) : !periodo && gastos.length === 0 ? (
            <div className="glass-card rounded-2xl border border-outline-variant/50 p-8 text-center">
              <span aria-hidden="true" className="material-symbols-outlined text-icone-xl text-on-surface-variant mb-4 block">payments</span>
              <h2 className="text-xl font-semibold text-on-surface mb-2">Nenhum gasto neste mês</h2>
              <p className="text-sm text-on-surface-variant">
                Anote acima ou mande <code className="text-primary">/gasto 45 mercado</code> no WhatsApp.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {porDia(visiveis).map(({ dia: d, itens }) => (
                <section key={d}>
                  <h2 className="flex items-baseline justify-between gap-4 text-xs font-semibold text-on-surface-variant uppercase tracking-wide mb-2 pr-2">
                    <span>{formatDate(d, "EEEE, dd/MM")}</span>
                    <span className="normal-case tabular-nums">{formatBRL(itens.reduce((s, g) => s + g.amount, 0))}</span>
                  </h2>
                  <ul className="glass-card rounded-2xl border border-outline-variant/50 divide-y divide-outline-variant/30">
                    {itens.map((g) => editando === g.id ? (
                      <EdicaoGasto
                        key={g.id}
                        gasto={g}
                        categorias={categorias}
                        onSalvar={(dados) => salvarEdicao(g.id, dados)}
                        onCancelar={() => setEditando(null)}
                      />
                    ) : (
                      <li key={g.id} className="flex items-center gap-4 pl-4 pr-2 py-1">
                        <span className="w-9 h-9 shrink-0 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
                          <span aria-hidden="true" className="material-symbols-outlined text-icone-md">{infoCategoria(g.category, categorias).icone}</span>
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm text-on-surface truncate">{g.description}</span>
                          <span className="flex items-center gap-1 whitespace-nowrap text-xs text-on-surface-variant">
                            {infoCategoria(g.category, categorias).nome}
                            {g.kind === 'purchase' && (
                              <span
                                className="material-symbols-outlined text-icone-sm"
                                title="Compra (aba Compras)"
                                aria-label="compra"
                                role="img"
                              >
                                shopping_bag
                              </span>
                            )}
                            {g.source === 'whatsapp' && (
                              <span
                                className="material-symbols-outlined text-icone-sm"
                                title="Anotado pelo WhatsApp"
                                aria-label="anotado pelo WhatsApp"
                                role="img"
                              >
                                chat
                              </span>
                            )}
                            {g.source === 'atalho' && (
                              <span
                                className="material-symbols-outlined text-icone-sm"
                                title="Anotado pelo atalho do iPhone"
                                aria-label="anotado pelo atalho do iPhone"
                                role="img"
                              >
                                widgets
                              </span>
                            )}
                            {g.source === 'importacao' && (
                              <span
                                className="material-symbols-outlined text-icone-sm"
                                title="Importado do extrato"
                                aria-label="importado do extrato"
                                role="img"
                              >
                                account_balance
                              </span>
                            )}
                          </span>
                        </span>
                        <span className="text-sm font-semibold text-on-surface tabular-nums">{formatBRL(g.amount)}</span>
                        <button
                          onClick={() => setEditando(g.id)}
                          className="w-11 h-11 flex items-center justify-center rounded-lg hover:bg-surface-container-high text-on-surface-variant hover:text-primary cursor-pointer"
                          aria-label={`Editar gasto ${g.description}`}
                        >
                          <span aria-hidden="true" className="material-symbols-outlined text-icone-sm">edit</span>
                        </button>
                        <button
                          onClick={() => apagar(g)}
                          className="w-11 h-11 flex items-center justify-center rounded-lg hover:bg-surface-container-high text-on-surface-variant hover:text-error cursor-pointer"
                          aria-label={`Excluir gasto ${g.description}`}
                        >
                          <span aria-hidden="true" className="material-symbols-outlined text-icone-sm">delete</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default Gastos
