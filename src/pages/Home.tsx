import React, { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { occurrencesApi } from '../api/occurrences'
import { checklistsApi } from '../api/checklists'
import { ChecklistsPausadosAviso } from '../components/checklist/ChecklistsPausadosAviso'
import { useRetomarChecklist } from '../hooks/useRetomarChecklist'
import { assetsApi } from '../api/assets'
import { investimentosApi } from '../api/investimentos'
import { notificationsApi } from '../api/notifications'
import { expensesApi } from '../api/expenses'
import wahaApi from '../api/waha'
import type { BillOccurrence, Checklist, ChecklistDashboardData, AssetWithQuote, ExpensesResponse } from '../types'
import { formatBRL, formatDate, formatPctComSinal, formatRelativeDate, getBillIcon } from '../utils/format'
import { SkeletonRow } from '../components/ui/Skeleton'
import { WhatsAppProfileCard, WhatsAppProfile } from '../components/whatsapp/WhatsAppProfileCard'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { parseISO, isToday, isTomorrow } from 'date-fns'
import { totalCarteira } from '../utils/carteira'
import { horaCurta } from '../utils/checklistDias'
import { rotuloPaga } from '../utils/pagamento'

function mesAtualSaoPaulo(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit',
  }).formatToParts(new Date())
  const ano = parts.find((p) => p.type === 'year')?.value ?? '2000'
  const mes = parts.find((p) => p.type === 'month')?.value ?? '01'
  return `${ano}-${mes}`
}

interface Pendencia {
  icone: string
  texto: string
  destino: string
}

const OccurrenceRow: React.FC<{ occurrence: BillOccurrence }> = ({ occurrence }) => {
  const { label, color } = formatRelativeDate(occurrence.due_date)
  const icon = getBillIcon(occurrence.bill_name ?? occurrence.bill?.name ?? '')
  const billName = occurrence.bill_name ?? occurrence.bill?.name ?? 'Sem nome'
  const paga = !!occurrence.paid_at

  return (
    <div className="p-3 sm:p-4 rounded-xl border bg-surface-container/50 hover:bg-surface-container transition-all duration-200 border-outline-variant/40">
      <div className="flex items-center gap-3">
        <div className={`w-1 h-10 rounded-full flex-shrink-0 ${paga ? 'bg-tertiary/50' : 'bg-primary/40'}`} />
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${paga ? 'bg-tertiary/15' : 'bg-primary/15'}`}>
          <span className={`material-symbols-outlined text-lg ${paga ? 'text-tertiary' : 'text-primary'}`} aria-hidden="true">
            {paga ? 'check_circle' : icon}
          </span>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-on-surface truncate">{billName}</p>
          <p className={`text-xs font-medium ${paga ? 'text-tertiary' : color}`}>
            {formatDate(occurrence.due_date)} · {paga && occurrence.paid_at ? rotuloPaga(occurrence.paid_at) : label}
          </p>
        </div>
        <p className={`text-sm font-bold flex-shrink-0 tabular-nums ${paga ? 'text-on-surface-variant' : 'text-on-surface'}`}>
          {formatBRL(occurrence.amount)}
        </p>
      </div>
    </div>
  )
}

/** As metas que já saíram e, depois, as que ainda vão sair hoje (com a hora): dá para adiantar. */
function metasDeHoje({ checklist, today, todayInfo }: ChecklistDashboardData): Array<{ texto: string; hora: number | null }> {
  const enviadas = today?.items ?? checklist?.items.map((i) => i.text) ?? []
  const depois = (todayInfo?.later ?? []).flatMap((g) => g.itens.map((texto) => ({ texto, hora: g.hora })))
  return [...enviadas.map((texto) => ({ texto, hora: null })), ...depois.filter((m) => !enviadas.includes(m.texto))]
}

const Home: React.FC = () => {
  const navigate = useNavigate()
  const { user } = useAuth()

  const [occurrences, setOccurrences] = useState<BillOccurrence[]>([])
  const [checklist, setChecklist] = useState<ChecklistDashboardData | null>(null)
  const [checklists, setChecklists] = useState<Checklist[]>([])
  const [gastos, setGastos] = useState<ExpensesResponse | null>(null)
  const [gastosErro, setGastosErro] = useState(false)
  const [ativos, setAtivos] = useState<AssetWithQuote[]>([])
  const [rendaFixa, setRendaFixa] = useState(0)
  const [profile, setProfile] = useState<WhatsAppProfile | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [connected, setConnected] = useState<boolean | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingProfile, setLoadingProfile] = useState(true)
  const [marcandoItem, setMarcandoItem] = useState<string | null>(null)
  const [enviandoChecklist, setEnviandoChecklist] = useState(false)
  const { success, info: showInfo, error: showError } = useToast()

  const carregar = useCallback(async () => {
    setLoading(true)
    setLoadingProfile(true)
    setProfileError(null)
    setConnected(null)

    // allSettled em tudo: o WAHA fora do ar não pode esconder os vencimentos.
    const [occR, checkR, ativosR, profileR, conexaoR, gastosR, listaR, fixaR] = await Promise.allSettled([
      occurrencesApi.upcoming(30),
      checklistsApi.dashboard(),
      assetsApi.list(),
      notificationsApi.getWhatsAppProfile(),
      wahaApi.getStatus(),
      expensesApi.list(mesAtualSaoPaulo()),
      checklistsApi.get(),
      investimentosApi.rendaFixa(),
    ])

    if (occR.status === 'fulfilled') setOccurrences(occR.value)
    if (checkR.status === 'fulfilled') setChecklist(checkR.value)
    if (listaR.status === 'fulfilled') setChecklists(listaR.value)
    if (ativosR.status === 'fulfilled') setAtivos(ativosR.value)
    if (fixaR.status === 'fulfilled') setRendaFixa(fixaR.value.total.bruto)
    if (gastosR.status === 'fulfilled') {
      setGastos(gastosR.value)
      setGastosErro(false)
    } else {
      setGastosErro(true)
    }

    if (profileR.status === 'fulfilled') {
      setProfile(profileR.value)
    } else {
      const err: any = profileR.reason
      setProfileError(err?.response?.data?.error ?? err?.message ?? 'Erro ao buscar perfil WhatsApp.')
    }

    // getStatus devolve { connected, status } — o booleano está no campo connected.
    setConnected(conexaoR.status === 'fulfilled' ? conexaoR.value.connected : false)
    setLoadingProfile(false)
    setLoading(false)
  }, [])

  useEffect(() => { carregar() }, [carregar])

  const { retomar, retomandoId } = useRetomarChecklist(carregar)

  const marcarItem = async (texto: string) => {
    if (!checklist?.checklist || !checklist.today || marcandoItem) return
    setMarcandoItem(texto)
    try {
      const updated = await checklistsApi.markToday(checklist.checklist.id, texto)
      setChecklist((prev) => prev?.today ? {
        ...prev,
        today: { ...prev.today, ...updated },
        itemStats: prev.itemStats.map((s) => (s.text === texto ? { ...s, week_done: s.week_done + 1 } : s)),
      } : prev)
      success('Item marcado.')
    } catch {
      showError('Não foi possível marcar o item.')
    } finally {
      setMarcandoItem(null)
    }
  }

  const enviarChecklist = async () => {
    if (!checklist?.checklist || enviandoChecklist) return
    setEnviandoChecklist(true)
    try {
      const { sent, reason } = await checklistsApi.sendNow(false, checklist.checklist.id)
      const updated = await checklistsApi.dashboard(checklist.checklist.id)
      setChecklist(updated)
      if (sent > 0) success('Checklist enviado para o WhatsApp.')
      else showInfo(`${reason ?? 'Nada para enviar agora'}.`)
    } catch (err: any) {
      showError(err.response?.data?.error ?? 'Não foi possível enviar o checklist.')
    } finally {
      setEnviandoChecklist(false)
    }
  }

  // Pendência de conta: vence hoje ou amanhã e ainda não foi marcada como paga.
  const pendencias: Pendencia[] = []

  for (const occ of occurrences) {
    if (occ.paid_at) continue
    const vencimento = parseISO(occ.due_date)
    if (isToday(vencimento) || isTomorrow(vencimento)) {
      pendencias.push({
        icone: getBillIcon(occ.bill_name ?? ''),
        texto: `${occ.bill_name ?? 'Conta'} · ${formatBRL(occ.amount)} · vence ${isToday(vencimento) ? 'hoje' : 'amanhã'}`,
        destino: '/contas/lista',
      })
    }
  }

  const hoje = checklist?.today
  const resumoCarteira = totalCarteira(ativos)
  const ativosComPosicao = ativos.filter((ativo) => ativo.quantity > 0)
  const resultadoCarteira = ativosComPosicao.reduce((total, ativo) => total + (ativo.profit_loss ?? 0), 0)
  const gastosRecentes = [...(gastos?.gastos ?? [])].sort((a, b) => b.spent_on.localeCompare(a.spent_on)).slice(0, 3)
  if (checklist?.checklist && hoje && hoje.completion_pct < 100) {
    pendencias.push({
      icone: 'checklist',
      texto: `Checklist de hoje em ${Math.round(hoje.completion_pct)}%`,
      destino: '/checklists/lista',
    })
  }

  for (const a of ativos) {
    if (a.target_triggered_at !== null || a.stop_triggered_at !== null) {
      pendencias.push({
        icone: a.target_triggered_at !== null ? 'flag' : 'shield',
        texto: `${a.ticker} bateu o ${a.target_triggered_at !== null ? 'alvo' : 'stop'} · alerta pausado`,
        destino: '/ativos/carteira',
      })
    }
  }

  return (
    <div className="mx-auto max-w-[1600px] space-y-4 animate-fadeIn">
      <section className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between" aria-label="Resumo do dia">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">Visão geral</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-on-surface">Seu dia, em foco</h2>
          <p className="mt-1 text-sm text-on-surface-variant">Acompanhe sua carteira, seus gastos e o que precisa de atenção.</p>
        </div>
        <button onClick={() => navigate('/ativos/carteira')} className="mt-2 inline-flex min-h-[44px] items-center gap-1 self-start text-sm font-medium text-primary hover:text-primary/80 sm:mt-0 sm:self-auto">
          Minha carteira <span aria-hidden="true" className="material-symbols-outlined text-lg">arrow_forward</span>
        </button>
      </section>

      <ChecklistsPausadosAviso checklists={checklists} retomandoId={retomandoId} onRetomar={retomar} />

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Indicadores principais">
        <button onClick={() => navigate('/ativos/carteira')} className="glass-card rounded-2xl border border-primary/30 bg-primary/5 p-4 text-left transition-colors hover:border-primary/60">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-on-surface-variant">Patrimônio investido</p>
            <span aria-hidden="true" className="material-symbols-outlined text-primary">account_balance</span>
          </div>
          {loading ? <div className="mt-3 h-8 w-36 animate-pulse rounded bg-surface-container-high" /> : (
            <p className="mt-2 text-3xl font-bold tabular-nums tracking-tight text-on-surface">{formatBRL(resumoCarteira.total + rendaFixa)}</p>
          )}
          <p className="mt-2 text-xs text-on-surface-variant">
            {loading ? 'Atualizando carteira…' : `${ativosComPosicao.length} ${ativosComPosicao.length === 1 ? 'posição' : 'posições'}${rendaFixa > 0 ? ` · ${formatBRL(rendaFixa)} em renda fixa` : ''}${resumoCarteira.semCotacao ? ` · ${resumoCarteira.semCotacao} sem cotação` : ''}`}
          </p>
        </button>

        <button onClick={() => navigate('/ativos/analise')} className="glass-card rounded-2xl border border-outline-variant/50 p-4 text-left transition-colors hover:border-outline-variant">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-on-surface-variant">Resultado da carteira</p>
            <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant">monitoring</span>
          </div>
          {loading ? <div className="mt-3 h-8 w-32 animate-pulse rounded bg-surface-container-high" /> : (
            <p className={`mt-2 text-2xl font-bold tabular-nums ${resultadoCarteira >= 0 ? 'text-tertiary' : 'text-error'}`}>
              {resultadoCarteira > 0 ? '+' : ''}{formatBRL(resultadoCarteira)}
            </p>
          )}
          <p className="mt-2 text-xs text-on-surface-variant">Variação sobre o preço médio</p>
        </button>

        <button onClick={() => navigate('/gastos')} className="glass-card rounded-2xl border border-outline-variant/50 p-4 text-left transition-colors hover:border-outline-variant">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-on-surface-variant">Gastos neste mês</p>
            <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant">payments</span>
          </div>
          {loading || gastosErro ? <p className="mt-3 text-sm text-on-surface-variant">{loading ? 'Carregando…' : 'Indisponível no momento'}</p> : (
            <p className="mt-2 text-2xl font-bold tabular-nums text-on-surface">{formatBRL(gastos?.total ?? 0)}</p>
          )}
          <p className="mt-2 text-xs text-on-surface-variant">
            {user?.monthly_expense_budget_limit != null ? `Limite ${formatBRL(Number(user.monthly_expense_budget_limit))}` : 'Acompanhe suas despesas do mês'}
          </p>
        </button>
        <div className="glass-card flex items-center gap-3 rounded-2xl border border-outline-variant/50 p-4">
          <span
            aria-hidden="true"
            className={`material-symbols-outlined rounded-xl p-2 ${
              connected === true
                ? 'bg-tertiary/10 text-tertiary'
                : connected === false
                  ? 'bg-error/10 text-error'
                  : 'bg-outline-variant/30 text-on-surface-variant'
            } ${connected === null ? 'animate-spin' : ''}`}
          >
            {connected === null ? 'progress_activity' : connected ? 'wifi' : 'wifi_off'}
          </span>
          <div className="min-w-0">
            <p className="text-xs text-on-surface-variant">WhatsApp conectado</p>
            <p className="truncate text-sm font-semibold text-on-surface">
              {loadingProfile ? 'Verificando…' : connected ? (profile?.pushName || user?.whatsapp_number || 'Conectado') : 'Desconectado'}
            </p>
          </div>
        </div>
      </section>

      <section className="grid gap-3 xl:grid-cols-2" aria-label="Maiores variações da carteira">
      {[{ title: 'Maiores altas', up: true }, { title: 'Maiores baixas', up: false }].map(({ title, up }) => {
        const destaques = ativos.filter((ativo) => ativo.quantity > 0 && ativo.profit_loss_pct !== null).sort((a, b) => up ? (b.profit_loss_pct ?? 0) - (a.profit_loss_pct ?? 0) : (a.profit_loss_pct ?? 0) - (b.profit_loss_pct ?? 0)).slice(0, 3)
        return <section key={title} className="glass-card rounded-2xl border border-outline-variant/50 p-4" aria-label={title}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-on-surface">{title}</h2>
            <p className="mt-0.5 text-xs text-on-surface-variant">Variação percentual das posições</p>
          </div>
          <button onClick={() => navigate('/ativos/carteira')} className="min-h-[44px] shrink-0 text-xs font-medium text-primary hover:text-primary/80">Ver carteira →</button>
        </div>
        {loading ? (
          <div className="space-y-3"><SkeletonRow /><SkeletonRow /></div>
        ) : destaques.length === 0 ? (
          <p className="py-5 text-center text-sm text-on-surface-variant">Sem posições com variação disponível.</p>
        ) : (
          <div className="divide-y divide-outline-variant/30">
            {destaques.map((ativo) => {
              const resultado = ativo.profit_loss
              return (
                <button key={ativo.id} onClick={() => navigate('/ativos/carteira')} className="flex min-h-[56px] w-full items-center gap-3 py-2 text-left hover:bg-surface-container/40">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${up ? 'bg-tertiary/10 text-tertiary' : 'bg-error/10 text-error'}`}>{ativo.ticker.slice(0, 2)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-on-surface">{ativo.ticker}</span>
                    <span className="block truncate text-xs text-on-surface-variant">{ativo.short_name} · {formatBRL(ativo.current_value ?? 0)}</span>
                  </span>
                  <span className="text-right">
                    <span className={`block text-sm font-semibold tabular-nums ${up ? 'text-tertiary' : 'text-error'}`}>{formatPctComSinal(ativo.profit_loss_pct ?? 0)}</span>
                    <span className="block text-xs tabular-nums text-on-surface-variant">{resultado !== null ? formatBRL(resultado) : '—'}</span>
                  </span>
                  <span aria-hidden="true" className="material-symbols-outlined text-lg text-on-surface-variant">chevron_right</span>
                </button>
              )
            })}
          </div>
        )}
      </section>})}
      </section>

      <div className="grid gap-3 xl:grid-cols-2">
      <div className="xl:col-span-2">
      <WhatsAppProfileCard
        profile={profile}
        whatsappNumber={user?.whatsapp_number ?? null}
        loading={loadingProfile}
        error={profileError}
        connected={connected}
        compact
      />
      </div>

      <section className="glass-card rounded-2xl border border-outline-variant/50 p-4" aria-labelledby="gastos-mes-titulo">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p id="gastos-mes-titulo" className="text-sm font-semibold text-on-surface">Gastos neste mês</p>
            {loading ? (
              <div className="mt-3 h-7 w-32 rounded bg-surface-container-high animate-pulse" />
            ) : gastosErro ? (
              <p className="mt-2 text-sm text-on-surface-variant">Não foi possível carregar os gastos.</p>
            ) : (
              <>
                <p className="mt-1 text-2xl font-bold tabular-nums text-on-surface">{formatBRL(gastos?.total ?? 0)}</p>
                {user?.monthly_expense_budget_limit != null ? (() => {
                  const limite = Number(user.monthly_expense_budget_limit)
                  const total = gastos?.total ?? 0
                  const passou = total > limite
                  const percentual = limite > 0 ? Math.round((total / limite) * 100) : 100
                  return (
                    <div className="mt-3 space-y-1.5">
                      <div
                        className="h-2 rounded-full bg-surface-container overflow-hidden"
                        role="progressbar"
                        aria-label="Limite mensal de gastos usado"
                        aria-valuenow={Math.min(percentual, 100)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div className={`h-full rounded-full ${passou ? 'bg-error' : 'bg-primary'}`} style={{ width: `${Math.min(percentual, 100)}%` }} />
                      </div>
                      <p className={`text-xs ${passou ? 'text-error' : 'text-on-surface-variant'}`}>
                        {passou
                          ? `${formatBRL(total - limite)} acima do limite de ${formatBRL(limite)}`
                          : `${formatBRL(limite - total)} restantes de ${formatBRL(limite)}`}
                      </p>
                    </div>
                  )
                })() : (
                  <button onClick={() => navigate('/configuracoes')} className="min-h-[44px] -mb-3 text-xs font-medium text-primary hover:text-primary/80">
                    Definir limite mensal →
                  </button>
                )}
              </>
            )}
          </div>
          <button onClick={() => navigate('/gastos')} className="min-h-[44px] shrink-0 text-xs font-medium text-primary hover:text-primary/80">
            Ver gastos →
          </button>
        </div>
        <div className="mt-4 border-t border-outline-variant/30 pt-3">
          <div className="mb-2 flex items-center justify-between"><p className="text-xs font-semibold text-on-surface">Últimos gastos</p><span className="text-xs text-on-surface-variant">{gastos?.gastos.length ?? 0} no mês</span></div>
          {loading ? <p className="text-xs text-on-surface-variant">Carregando…</p> : gastosErro ? <p className="text-xs text-on-surface-variant">Gastos indisponíveis.</p> : gastosRecentes.length === 0 ? <p className="text-xs text-on-surface-variant">Nenhum gasto registrado neste mês.</p> : <div className="divide-y divide-outline-variant/30">{gastosRecentes.map((gasto) => <button key={gasto.id} onClick={() => navigate('/gastos')} className="flex min-h-11 w-full items-center gap-2 py-2 text-left"><span className="min-w-0 flex-1 truncate text-xs text-on-surface">{gasto.description}</span><span className="shrink-0 text-xs tabular-nums text-on-surface-variant">{formatDate(gasto.spent_on)}</span><span className="shrink-0 text-xs font-semibold tabular-nums text-on-surface">{formatBRL(gasto.amount)}</span></button>)}</div>}
        </div>
      </section>

      <section className="glass-card rounded-2xl border border-outline-variant/50 p-5" aria-labelledby="checklist-hoje-titulo">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h3 id="checklist-hoje-titulo" className="text-base font-semibold text-on-surface">Checklist de hoje</h3>
            {checklist?.checklist && <p className="text-xs text-on-surface-variant">{checklist.checklist.name}</p>}
          </div>
          <button onClick={() => navigate('/checklists/lista')} className="min-h-[44px] text-xs font-medium text-primary hover:text-primary/80">
            Ver checklist →
          </button>
        </div>
        {loading ? (
          <div className="space-y-3"><SkeletonRow /><SkeletonRow /></div>
        ) : !checklist?.checklist ? (
          <div className="text-center py-3">
            <p className="text-sm text-on-surface-variant mb-3">Ainda não há checklist cadastrado.</p>
            <button onClick={() => navigate('/checklists/lista')} className="btn-primary mx-auto min-h-[44px]">Criar checklist</button>
          </div>
        ) : !checklist.today ? (
          checklist.todayInfo && checklist.todayInfo.count === 0 ? (
            <div className="text-center py-2">
              <span aria-hidden="true" className="material-symbols-outlined text-warning mb-1 block">event_busy</span>
              <p className="text-sm text-on-surface-variant mb-3">
                Hoje não haverá envio: nenhuma meta está ativa.
              </p>
              <button onClick={() => navigate('/checklists/lista')} className="btn-ghost mx-auto min-h-[44px] text-sm">
                Ajustar dias das metas
              </button>
            </div>
          ) : (
            <div className="text-center py-2">
              <p className="text-sm text-on-surface-variant mb-3">
                {checklist.todayInfo?.reason === 'texto'
                  ? 'Hoje há 1 meta ativa: ela chega por mensagem, para marcar por aqui ou com /marcar.'
                  : 'O checklist ainda não foi enviado hoje.'}
              </p>
              <button onClick={enviarChecklist} disabled={enviandoChecklist} className="btn-primary mx-auto min-h-[44px] disabled:opacity-50">
                {enviandoChecklist ? 'Enviando…' : 'Enviar checklist para o WhatsApp'}
              </button>
            </div>
          )
        ) : (
          <>
            {checklist.today.status === 'pending' && (
              <p className="mb-3 text-xs text-on-surface-variant">Aguardando o envio da enquete para liberar as marcações.</p>
            )}
            <div className="flex items-center gap-3 mb-3">
              <div className="h-2 flex-1 rounded-full bg-surface-container overflow-hidden" role="progressbar" aria-label="Progresso do checklist de hoje" aria-valuenow={checklist.today.completion_pct} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.min(checklist.today.completion_pct, 100)}%` }} />
              </div>
              <span className="text-sm font-semibold tabular-nums text-on-surface">{checklist.today.completed_count}/{checklist.today.total_count}</span>
            </div>
            <div className="divide-y divide-outline-variant/30">
              {metasDeHoje(checklist).map(({ texto, hora }) => {
                const marcado = checklist.today!.selected_options.includes(texto)
                const stat = checklist.itemStats.find((s) => s.text === texto)
                const ocupado = marcandoItem === texto
                return (
                  <button
                    key={texto}
                    type="button"
                    onClick={() => marcarItem(texto)}
                    disabled={marcado || !!marcandoItem || checklist.today!.status === 'pending'}
                    aria-pressed={marcado}
                    className="w-full min-h-[48px] flex items-center gap-3 py-2 text-left disabled:cursor-default"
                  >
                    <span className={`material-symbols-outlined text-xl ${marcado ? 'text-tertiary' : 'text-outline'}`} style={marcado ? { fontVariationSettings: "'FILL' 1" } : undefined} aria-hidden="true">
                      {marcado ? 'check_circle' : 'radio_button_unchecked'}
                    </span>
                    <span className={`flex-1 min-w-0 text-sm ${marcado ? 'text-on-surface' : 'text-on-surface-variant'}`}>
                      {texto}
                      {(hora !== null || !!stat?.weekly_goal) && (
                        <span className="block text-xs text-on-surface-variant tabular-nums">
                          {[
                            hora !== null && `Enquete às ${horaCurta(hora)}`,
                            stat?.weekly_goal && `${stat.week_done} de ${stat.weekly_goal} nesta semana`,
                          ].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </span>
                    {!marcado && <span className="text-xs text-primary">{ocupado ? 'Marcando…' : 'Marcar'}</span>}
                    {marcado && <span className="sr-only">Marcado hoje</span>}
                  </button>
                )
              })}
            </div>
          </>
        )}
      </section>

      {!loading && pendencias.length > 0 && (
        <div className="xl:col-span-2">
          <p className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wide mb-3 flex items-center gap-1.5">
            <span aria-hidden="true" className="material-symbols-outlined text-base text-primary">priority_high</span>
            Precisa de você hoje
          </p>
          <div className="space-y-2">
            {pendencias.map((p, i) => (
              <button
                key={`${p.destino}-${i}`}
                onClick={() => navigate(p.destino)}
                className="w-full flex items-center gap-3 p-3 min-h-[56px] rounded-xl bg-surface-container/50 hover:bg-surface-container border border-outline-variant/40 transition-colors text-left"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-primary text-lg flex-shrink-0">{p.icone}</span>
                <span className="text-sm text-on-surface flex-1 min-w-0 truncate">{p.texto}</span>
                <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant text-lg flex-shrink-0">chevron_right</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-3 xl:col-span-2">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-on-surface">Próximos vencimentos <span className="ml-1 text-xs font-normal text-on-surface-variant">{occurrences.length} no período</span></h3>
          <button
            onClick={() => navigate('/notificacoes')}
            className="text-xs text-primary hover:text-primary/80 font-medium transition-colors min-h-[44px]"
          >
            Ver notificações →
          </button>
        </div>

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)}
          </div>
        ) : occurrences.length === 0 ? (
          <div className="glass-card rounded-2xl border border-outline-variant/50 p-12 text-center">
            <span aria-hidden="true" className="material-symbols-outlined text-4xl text-on-surface-variant mb-3 block">celebration</span>
            <p className="text-on-surface font-semibold mb-1">Tudo em dia!</p>
            <p className="text-sm text-on-surface-variant">Nenhum vencimento próximo.</p>
            <button onClick={() => navigate('/contas/nova')} className="btn-primary mx-auto mt-4">
              <span aria-hidden="true" className="material-symbols-outlined text-lg">add</span>
              Adicionar Conta
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {occurrences.slice(0, 3).map((occ) => <OccurrenceRow key={occ.id} occurrence={occ} />)}
          </div>
        )}
      </div>
      </div>
    </div>
  )
}

export default Home
