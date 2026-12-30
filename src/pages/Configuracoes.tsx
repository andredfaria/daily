import React, { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import client from '../api/client'
import { notificationsApi } from '../api/notifications'
import type { StatusWhatsapp, User } from '../types'
import { useToast } from '../context/ToastContext'
import { exibirTelefone } from '../utils/telefone'
import NumberField from '../components/ui/NumberField'
import { formatNumericInput, parseNumericInput } from '../utils/numberInput'
import { useAuth } from '../context/AuthContext'
import { useSair } from '../hooks/useSair'
import { COMANDOS_WHATSAPP } from '../utils/comandosWhatsapp'
import { WhatsAppProfileCard, WhatsAppProfile } from '../components/whatsapp/WhatsAppProfileCard'
import WhatsappDesconectadoAviso from '../components/whatsapp/WhatsappDesconectadoAviso'
import DispositivosCard from '../components/sessoes/DispositivosCard'
import AtalhoIphoneCard from '../components/sessoes/AtalhoIphoneCard'
import AssistenteCard from '../components/conta/AssistenteCard'
import InstalarAppCard from '../components/conta/InstalarAppCard'
import ContasCompartilhadasCard from '../components/conta/ContasCompartilhadasCard'
import SeusDadosCard from '../components/conta/SeusDadosCard'
import TrocarNumero from '../components/conta/TrocarNumero'
import AvisoErro from '../components/ui/AvisoErro'
import Interruptor from '../components/ui/Interruptor'
import AgendaCard from '../components/sessoes/AgendaCard'
import Select from '../components/ui/Select'

const NOTIFICATION_HOURS = [7, 8, 9, 10, 12, 18]
// B3 negocia das 10h às 17h BRT; antes da abertura a brapi devolve o fechamento
// anterior e o alerta de ação/FII nunca dispara. Limita o seletor a 11h-23h para
// que quem configurar essa hora sempre receba o alerta. Cripto não tem essa
// restrição, mas usa o mesmo horário — ver validação no backend (aceita 0-23).
const ASSET_ALERT_HOURS = Array.from({ length: 13 }, (_, i) => i + 11)

interface NotificationSettings {
  whatsapp_alerts: boolean
  days_before: number
  notification_time: number
  asset_alerts_enabled: boolean
  asset_alert_hour: number
}

interface UserResponse extends User {
  asset_alerts_enabled?: boolean
  asset_alert_hour?: number
}

interface SummaryBudgetSettings {
  summary_enabled: boolean
  summary_day_of_week: number
  monthly_expense_budget_limit: string
  /** % de variação que destaca a conta; vazio desliga. */
  bill_variation_alert_pct: string
  monthly_summary_enabled: boolean
}

const DAYS_OF_WEEK = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

const Configuracoes: React.FC = () => {
  const { refreshUser } = useAuth()
  const { sair, saindo } = useSair()
  const [user, setUser] = useState<User | null>(null)
  const [loadingUser, setLoadingUser] = useState(true)
  const [falhou, setFalhou] = useState(false)
  const [editingProfile, setEditingProfile] = useState(false)
  const [profileName, setProfileName] = useState('')
  const [trocandoNumero, setTrocandoNumero] = useState(false)
  const [savingProfile, setSavingProfile] = useState(false)

  const [notifSettings, setNotifSettings] = useState<NotificationSettings>({
    whatsapp_alerts: true,
    days_before: 3,
    notification_time: 8,
    asset_alerts_enabled: true,
    asset_alert_hour: 11,
  })
  const [savingNotif, setSavingNotif] = useState(false)

  const [summarySettings, setSummarySettings] = useState<SummaryBudgetSettings>({
    summary_enabled: false,
    summary_day_of_week: 1,
    monthly_expense_budget_limit: '',
    bill_variation_alert_pct: '',
    monthly_summary_enabled: false,
  })
  const [savingSummary, setSavingSummary] = useState(false)

  const [wahaStatus, setWahaStatus] = useState<'loading' | 'connected' | 'disconnected'>('loading')
  const [sessao, setSessao] = useState<StatusWhatsapp | null>(null)
  const [reconnecting, setReconnecting] = useState(false)

  const [wahaProfile, setWahaProfile] = useState<WhatsAppProfile | null>(null)
  const [loadingProfile, setLoadingProfile] = useState(true)
  const [profileError, setProfileError] = useState<string | null>(null)

  const [testingMessage, setTestingMessage] = useState(false)
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null)

  const [dispatching, setDispatching] = useState(false)
  const [dispatchResult, setDispatchResult] = useState<{ sent: number; failed: number; skipped: number } | null>(null)

  const [reactivatingAccount, setReactivatingAccount] = useState(false)

  const { success, error: showError } = useToast()

  const fetchUser = useCallback(async () => {
    try {
      setLoadingUser(true)
      setFalhou(false)
      const res = await client.get<UserResponse>('/users/me')
      const u = res.data
      setUser(u)
      setProfileName(u.name ?? '')
      setNotifSettings({
        // O MySQL devolve 0/1; sem converter, `0 && <campo>` aparece como "0" na tela.
        whatsapp_alerts: !!(u.whatsapp_alerts_enabled ?? true),
        days_before: u.default_days_before_alert ?? 3,
        notification_time: u.notification_time ?? 8,
        asset_alerts_enabled: !!(u.asset_alerts_enabled ?? true),
        asset_alert_hour: u.asset_alert_hour ?? 11,
      })
      setSummarySettings({
        summary_enabled: !!u.summary_enabled,
        summary_day_of_week: u.summary_day_of_week ?? 1,
        monthly_expense_budget_limit:
          u.monthly_expense_budget_limit != null
            ? formatNumericInput(Number(u.monthly_expense_budget_limit), 2, { padDecimals: true })
            : '',
        bill_variation_alert_pct: u.bill_variation_alert_pct != null ? String(u.bill_variation_alert_pct) : '',
        monthly_summary_enabled: !!(u.monthly_summary_enabled ?? true),
      })
    } catch {
      // Sem os dados de verdade a tela não abre: salvar por cima gravaria os padrões.
      setFalhou(true)
    } finally {
      setLoadingUser(false)
    }
  }, [])

  const fetchWahaStatus = useCallback(async () => {
    try {
      const res = await notificationsApi.getWahaStatus()
      setSessao(res)
      setWahaStatus(res.connected ? 'connected' : 'disconnected')
    } catch {
      setWahaStatus('disconnected')
    }
  }, [])

  const fetchWahaProfile = useCallback(async () => {
    setLoadingProfile(true)
    setProfileError(null)
    try {
      const data = await notificationsApi.getWhatsAppProfile()
      setWahaProfile(data)
    } catch (err: any) {
      const msg = err.response?.data?.error ?? err.message ?? 'Erro ao buscar perfil WhatsApp.'
      setProfileError(msg)
    } finally {
      setLoadingProfile(false)
    }
  }, [])

  useEffect(() => {
    fetchUser()
    fetchWahaStatus()
    fetchWahaProfile()
  }, [fetchUser, fetchWahaStatus, fetchWahaProfile])

  const handleSaveProfile = async () => {
    if (!profileName.trim()) return
    setSavingProfile(true)
    try {
      await client.patch('/users/me', { name: profileName.trim() })
      setUser((prev) => (prev ? { ...prev, name: profileName.trim() } : prev))
      refreshUser().catch(() => {})
      setEditingProfile(false)
      success('Perfil atualizado!')
    } catch {
      showError('Erro ao atualizar perfil.')
    } finally {
      setSavingProfile(false)
    }
  }

  const handleSaveNotifications = async () => {
    setSavingNotif(true)
    const prev = { ...notifSettings }
    try {
      await client.patch('/users/me', {
        whatsapp_alerts_enabled: notifSettings.whatsapp_alerts,
        default_days_before_alert: notifSettings.days_before,
        notification_time: notifSettings.notification_time,
        asset_alerts_enabled: notifSettings.asset_alerts_enabled,
        asset_alert_hour: notifSettings.asset_alert_hour,
      })
      // Conta nova começa com a antecedência do usuário em sessão.
      refreshUser().catch(() => {})
      success('Configurações salvas!')
    } catch {
      setNotifSettings(prev)
      showError('Erro ao salvar configurações.')
    } finally {
      setSavingNotif(false)
    }
  }

  const handleSaveSummaryBudget = async () => {
    setSavingSummary(true)
    const prev = { ...summarySettings }
    try {
      // Campo vazio desliga o alerta de orçamento — vira null, não zero.
      const expenseBudgetVal = parseNumericInput(summarySettings.monthly_expense_budget_limit)
      await client.patch('/users/me', {
        summary_enabled: summarySettings.summary_enabled,
        summary_day_of_week: summarySettings.summary_day_of_week,
        monthly_expense_budget_limit: expenseBudgetVal,
        bill_variation_alert_pct: parseNumericInput(summarySettings.bill_variation_alert_pct),
        monthly_summary_enabled: summarySettings.monthly_summary_enabled,
      })
      // A página de Gastos lê o limite do usuário em sessão.
      refreshUser().catch(() => {})
      success('Resumo e orçamento salvos!')
    } catch {
      setSummarySettings(prev)
      showError('Erro ao salvar configurações de resumo.')
    } finally {
      setSavingSummary(false)
    }
  }

  const handleReconnect = async () => {
    setReconnecting(true)
    try {
      await notificationsApi.reconnectWaha()
      await fetchWahaStatus()
      success('Reconexão iniciada!')
    } catch {
      showError('Erro ao reconectar WAHA.')
    } finally {
      setReconnecting(false)
    }
  }

  const handleTestMessage = async () => {
    setTestingMessage(true)
    setTestResult(null)
    try {
      const result = await notificationsApi.testMessage()
      if (result.success) {
        setTestResult({ success: true, message: `Mensagem enviada com sucesso para ${result.to}!` })
      } else {
        setTestResult({ success: false, message: result.error ?? 'Erro desconhecido.' })
      }
    } catch (err: any) {
      const detail = err.response?.data?.error ?? err.message ?? 'Erro de conexão.'
      setTestResult({ success: false, message: detail })
    } finally {
      setTestingMessage(false)
    }
  }

  const handleDispatch = async () => {
    setDispatching(true)
    setDispatchResult(null)
    try {
      const result = await notificationsApi.dispatch()
      setDispatchResult(result)
    } catch (err: any) {
      const detail = err.response?.data?.error ?? err.message ?? 'Erro de conexão.'
      setTestResult({ success: false, message: `Erro no disparo: ${detail}` })
    } finally {
      setDispatching(false)
    }
  }

  const handleReactivateAccount = async () => {
    setReactivatingAccount(true)
    try {
      await client.patch('/users/me', { is_active: true })
      setUser((prev) => (prev ? { ...prev, is_active: true } : prev))
      success('Conta reativada! Você voltará a receber lembretes por WhatsApp.')
    } catch {
      showError('Erro ao reativar conta.')
    } finally {
      setReactivatingAccount(false)
    }
  }

  if (falhou) {
    return <AvisoErro texto="Não foi possível carregar as configurações." onTentar={fetchUser} />
  }

  return (
    <div className="space-y-6 animate-fadeIn">
      {wahaStatus === 'disconnected' && (
        <WhatsappDesconectadoAviso sessao={sessao} reconectando={reconnecting} onReconectar={handleReconnect} />
      )}
      {user && !user.is_active && (
        <div className="rounded-2xl border border-error/30 bg-error/10 p-5 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-start gap-3">
            <span className="material-symbols-outlined text-error" aria-hidden="true">pause_circle</span>
            <div>
              <p className="text-sm font-semibold text-on-surface">Seus lembretes por WhatsApp estão pausados</p>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Enquanto estiver pausado você não recebe lembretes de contas nem enquetes de checklist. Reative quando quiser voltar a receber.
              </p>
            </div>
          </div>
          <button
            onClick={handleReactivateAccount}
            disabled={reactivatingAccount}
            className="btn-primary flex-shrink-0"
          >
            {reactivatingAccount ? 'Reativando...' : 'Reativar'}
          </button>
        </div>
      )}
      <div className="columns-1 lg:columns-2 gap-5">
        <div className="contents">

          {/* Profile Card */}
          <div className="section-card mb-5 break-inside-avoid">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary" aria-hidden="true">person</span>
                <h2 className="text-base font-semibold text-on-surface">Perfil</h2>
              </div>
              {!editingProfile && (
                <button onClick={() => setEditingProfile(true)} className="btn-ghost text-xs">
                  <span className="material-symbols-outlined text-base" aria-hidden="true">edit</span>
                  Editar Perfil
                </button>
              )}
            </div>

            {loadingUser ? (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-12 shimmer-bg rounded-xl" />
                ))}
              </div>
            ) : editingProfile ? (
              <div className="space-y-4">
                <div>
                  <label htmlFor="perfil-nome" className="label">Nome</label>
                  <input
                    id="perfil-nome"
                    type="text"
                    autoComplete="name"
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div className="flex gap-3">
                  <button onClick={handleSaveProfile} disabled={savingProfile} className="btn-primary">
                    {savingProfile && (
                      <span className="w-4 h-4 border-2 border-on-primary-fixed border-t-transparent rounded-full animate-spin" />
                    )}
                    Salvar
                  </button>
                  <button onClick={() => setEditingProfile(false)} className="btn-ghost">
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <ProfileField icon="badge" label="Nome" value={user?.name ?? 'Não definido'} />
                <ProfileField icon="chat" label="WhatsApp" value={exibirTelefone(user?.whatsapp_number)}>
                  <button onClick={() => setTrocandoNumero(true)} className="btn-ghost min-h-[44px] px-2 text-primary">Trocar</button>
                </ProfileField>
                <ProfileField icon="schedule" label="Fuso Horário" value={user?.timezone ?? 'America/Sao_Paulo'} />
              </div>
            )}
          </div>

          {/* WhatsApp Profile Card */}
          <div className="mb-5 break-inside-avoid">
            <WhatsAppProfileCard
              profile={wahaProfile}
              whatsappNumber={user?.whatsapp_number ?? null}
              loading={loadingProfile}
              error={profileError}
              onRefresh={fetchWahaProfile}
            />
          </div>

          {/* Summary & Budget Card */}
          <div className="section-card mb-5 break-inside-avoid">
            <div className="flex items-center gap-2 mb-5">
              <span className="material-symbols-outlined text-primary" aria-hidden="true">bar_chart</span>
              <h2 className="text-base font-semibold text-on-surface">Resumo e orçamento</h2>
            </div>

            <div className="space-y-4">
              <Interruptor
                rotulo="Resumo semanal"
                descricao="Receber resumo via WhatsApp no dia configurado"
                ligado={summarySettings.summary_enabled}
                onChange={(v) => setSummarySettings((prev) => ({ ...prev, summary_enabled: v }))}
              />

              <Interruptor
                rotulo="Resumo mensal no WhatsApp"
                descricao="Receba um fechamento do mês anterior no dia 1, com total por categoria e comparação com o orçamento."
                ligado={summarySettings.monthly_summary_enabled}
                onChange={(v: boolean) => setSummarySettings((s) => ({ ...s, monthly_summary_enabled: v }))}
              />

              {summarySettings.summary_enabled && (
                <div>
                  <label htmlFor="resumo-dia" className="label">Dia do resumo</label>
                  <Select
                    id="resumo-dia"
                    value={String(summarySettings.summary_day_of_week)}
                    onChange={(v) => setSummarySettings((prev) => ({ ...prev, summary_day_of_week: Number(v) }))}
                    options={DAYS_OF_WEEK.map((day, idx) => ({ value: String(idx), label: day, icon: 'calendar_today' }))}
                  />
                </div>
              )}

              <div className="pt-2 border-t border-outline-variant/30">
                <p className="text-xs text-on-surface-variant mb-3">
                  Você recebe um alerta no WhatsApp quando os gastos do mês chegarem a 80% do limite e quando passarem dele. Contas não entram: elas servem só para lembrete de vencimento. Deixe vazio para desativar.
                </p>
                <NumberField
                  label="Limite mensal de gastos"
                  mode="currency"
                  min={0}
                  prefix="R$"
                  placeholder="Ex.: 800,00"
                  value={summarySettings.monthly_expense_budget_limit}
                  onChange={(v) =>
                    setSummarySettings((prev) => ({ ...prev, monthly_expense_budget_limit: v }))
                  }
                />
                <p className="text-xs text-on-surface-variant mt-2">
                  Limite por categoria se define em{' '}
                  <Link to="/gastos/metas" className="text-primary font-medium">Gastos › Metas</Link>.
                </p>
              </div>

              <div className="pt-2 border-t border-outline-variant/30">
                <NumberField
                  label="Avisar quando a conta variar mais de"
                  mode="integer"
                  min={5}
                  max={200}
                  suffix="%"
                  placeholder="Desligado"
                  hint="Compara com a média dos últimos pagamentos ao pagar ou informar o valor. De 5 a 200; vazio desliga."
                  value={summarySettings.bill_variation_alert_pct}
                  onChange={(v) => setSummarySettings((prev) => ({ ...prev, bill_variation_alert_pct: v }))}
                />
              </div>

              <button
                onClick={handleSaveSummaryBudget}
                disabled={savingSummary}
                className="btn-primary w-full justify-center mt-2"
              >
                {savingSummary ? (
                  <span className="w-4 h-4 border-2 border-on-primary-fixed border-t-transparent rounded-full animate-spin" />
                ) : (
                  <span className="material-symbols-outlined text-lg" aria-hidden="true">save</span>
                )}
                Salvar
              </button>
            </div>
          </div>

          {/* Notifications Card */}
          <div className="section-card mb-5 break-inside-avoid">
            <div className="flex items-center gap-2 mb-5">
              <span className="material-symbols-outlined text-primary" aria-hidden="true">notifications</span>
              <h2 className="text-base font-semibold text-on-surface">Notificações</h2>
            </div>

            <div className="space-y-4">
              <Interruptor
                rotulo="Alertas WhatsApp"
                descricao="Receber alertas de vencimento"
                ligado={notifSettings.whatsapp_alerts}
                onChange={(v) => setNotifSettings((prev) => ({ ...prev, whatsapp_alerts: v }))}
              />
              <Interruptor
                rotulo="Alertas de ativos"
                descricao="Receber aviso de preço-alvo e stop"
                ligado={notifSettings.asset_alerts_enabled}
                onChange={(v) => setNotifSettings((prev) => ({ ...prev, asset_alerts_enabled: v }))}
              />

              <div className="pt-2 border-t border-outline-variant/30 space-y-3">
                <div>
                  <label className="label">Dias de antecedência</label>
                  <div className="flex items-center gap-3 mt-2">
                    <button
                      type="button"
                      aria-label="Diminuir um dia de antecedência"
                      disabled={notifSettings.days_before <= 0}
                      onClick={() =>
                        setNotifSettings((p) => ({ ...p, days_before: Math.max(0, p.days_before - 1) }))
                      }
                      className="w-11 h-11 rounded-lg bg-surface-container border border-outline-variant/50 flex items-center justify-center text-on-surface hover:bg-surface-container-high transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <span className="material-symbols-outlined text-base" aria-hidden="true">remove</span>
                    </button>
                    <span
                      aria-live="polite"
                      className="w-10 text-center text-base font-semibold text-on-surface tabular-nums"
                    >
                      {notifSettings.days_before}
                    </span>
                    <button
                      type="button"
                      aria-label="Aumentar um dia de antecedência"
                      disabled={notifSettings.days_before >= 30}
                      onClick={() =>
                        setNotifSettings((p) => ({ ...p, days_before: Math.min(30, p.days_before + 1) }))
                      }
                      className="w-11 h-11 rounded-lg bg-surface-container border border-outline-variant/50 flex items-center justify-center text-on-surface hover:bg-surface-container-high transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <span className="material-symbols-outlined text-base" aria-hidden="true">add</span>
                    </button>
                    <span className="text-sm text-on-surface-variant">nas contas novas</span>
                  </div>
                </div>

                {notifSettings.whatsapp_alerts && (
                  <div>
                    <label htmlFor="notif-horario" className="label">Horário de envio</label>
                    <Select
                      id="notif-horario"
                      value={String(notifSettings.notification_time)}
                      onChange={(v) => setNotifSettings((p) => ({ ...p, notification_time: Number(v) }))}
                      options={NOTIFICATION_HOURS.map((h) => ({ value: String(h), label: `${String(h).padStart(2, '0')}:00`, icon: 'schedule' }))}
                    />
                  </div>
                )}

                {notifSettings.asset_alerts_enabled && (
                  <div>
                    <label htmlFor="ativos-horario" className="label">Horário do alerta de ativos</label>
                    <Select
                      id="ativos-horario"
                      value={String(notifSettings.asset_alert_hour)}
                      onChange={(v) => setNotifSettings((p) => ({ ...p, asset_alert_hour: Number(v) }))}
                      options={ASSET_ALERT_HOURS.map((h) => ({ value: String(h), label: `${String(h).padStart(2, '0')}:00`, icon: 'schedule' }))}
                    />
                    <p className="text-xs text-on-surface-variant mt-1">
                      Você recebe um aviso quando algum ativo atingir o preço-alvo ou o stop.
                      Ações e FIIs só são checados após a abertura do pregão.
                    </p>
                  </div>
                )}
              </div>

              <button
                onClick={handleSaveNotifications}
                disabled={savingNotif}
                className="btn-primary w-full justify-center mt-2"
              >
                {savingNotif ? (
                  <span className="w-4 h-4 border-2 border-on-primary-fixed border-t-transparent rounded-full animate-spin" />
                ) : (
                  <span className="material-symbols-outlined text-lg" aria-hidden="true">save</span>
                )}
                Salvar
              </button>
            </div>
          </div>

          {/* Test / Dispatch Card */}
          <div className="section-card mb-5 break-inside-avoid">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary" aria-hidden="true">send</span>
                <h2 className="text-base font-semibold text-on-surface">WhatsApp</h2>
              </div>
              {/* Status WAHA */}
              <div className="flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    wahaStatus === 'connected'
                      ? 'bg-tertiary'
                      : wahaStatus === 'disconnected'
                      ? 'bg-error'
                      : 'bg-outline animate-pulse'
                  }`}
                />
                <span className="text-xs text-on-surface-variant">
                  {wahaStatus === 'connected' ? 'Conectado' : wahaStatus === 'disconnected' ? 'Desconectado' : '...'}
                </span>
                {wahaStatus === 'disconnected' && (
                  <button
                    onClick={handleReconnect}
                    disabled={reconnecting}
                    className="btn-ghost text-xs ml-1 px-2"
                  >
                    {reconnecting ? 'Reconectando…' : 'Reconectar'}
                  </button>
                )}
              </div>
            </div>

            <p className="text-xs text-on-surface-variant mb-4 leading-relaxed">
              Valide a integração enviando uma mensagem de teste, ou dispare manualmente as notificações agendadas para hoje.
            </p>

            <div className="space-y-2">
              <button
                onClick={handleTestMessage}
                disabled={testingMessage}
                className="btn-primary w-full justify-center"
              >
                {testingMessage ? (
                  <>
                    <span className="w-4 h-4 border-2 border-on-primary-fixed border-t-transparent rounded-full animate-spin" />
                    Enviando...
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-lg" aria-hidden="true">send</span>
                    Mensagem de Teste
                  </>
                )}
              </button>

              <button
                onClick={handleDispatch}
                disabled={dispatching}
                className="btn-ghost w-full justify-center"
              >
                {dispatching ? (
                  <>
                    <span className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                    Disparando...
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-lg" aria-hidden="true">notifications_active</span>
                    Disparar Notificações de Hoje
                  </>
                )}
              </button>
            </div>

            {testResult && (
              <div
                className={`mt-4 p-3 rounded-xl flex items-start gap-2.5 text-sm ${
                  testResult.success
                    ? 'bg-tertiary/10 border border-tertiary/30 text-tertiary'
                    : 'bg-error-container/30 border border-error/30 text-error'
                }`}
              >
                <span className="material-symbols-outlined text-base flex-shrink-0 mt-0.5" aria-hidden="true">
                  {testResult.success ? 'check_circle' : 'error'}
                </span>
                <p className="leading-relaxed">{testResult.message}</p>
              </div>
            )}

            {dispatchResult && (
              <div className="mt-4 p-3 rounded-xl bg-surface-container border border-outline-variant/30 text-sm">
                <p className="text-on-surface font-medium mb-2">Resultado do disparo:</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  <span className="flex items-center gap-1 text-tertiary">
                    <span className="material-symbols-outlined text-base" aria-hidden="true">check_circle</span>
                    {dispatchResult.sent} enviadas
                  </span>
                  <span className="flex items-center gap-1 text-error">
                    <span className="material-symbols-outlined text-base" aria-hidden="true">cancel</span>
                    {dispatchResult.failed} falhas
                  </span>
                  <span className="flex items-center gap-1 text-on-surface-variant">
                    <span className="material-symbols-outlined text-base" aria-hidden="true">skip_next</span>
                    {dispatchResult.skipped} ignoradas
                  </span>
                </div>
              </div>
            )}
          </div>

        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <div className="space-y-5">
          <AssistenteCard />
          <ContasCompartilhadasCard />
          <AtalhoIphoneCard />
          <AgendaCard />
          <InstalarAppCard />
        </div>
        <div className="space-y-5">
          <DispositivosCard />
          <SeusDadosCard />
        </div>
      </div>

      {/* Comandos por WhatsApp — lista em utils/comandosWhatsapp.ts */}
      <section className="section-card" aria-labelledby="comandos-whatsapp-titulo">
        <div className="flex items-center gap-2 mb-2">
          <span className="material-symbols-outlined text-primary" aria-hidden="true">terminal</span>
          <h2 id="comandos-whatsapp-titulo" className="text-base font-semibold text-on-surface">Comandos no WhatsApp</h2>
        </div>
        <p className="text-sm text-on-surface-variant mb-4 leading-relaxed">
          Mande uma destas mensagens para o número do Rotina e receba a resposta na hora.
        </p>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
          {COMANDOS_WHATSAPP.map((c) => (
            <div key={c.comando} className="min-w-0 flex items-start gap-3 rounded-xl border border-outline-variant/30 bg-surface-container/50 p-3">
              <code className="shrink-0 px-2 py-0.5 rounded-md bg-surface-container text-primary font-mono text-xs">
                {c.comando}
              </code>
              <span className="min-w-0 text-sm text-on-surface-variant leading-relaxed">{c.descricao}</span>
            </div>
          ))}
          <Link
            to="/como-usar#whatsapp"
            className="flex min-h-[68px] items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm font-medium text-primary transition-colors hover:bg-primary/10"
          >
            <span className="min-w-0">
              <span className="block font-semibold">Ver exemplos e guia completo</span>
              <span className="mt-0.5 block text-xs text-on-surface-variant">Confira respostas e detalhes de uso.</span>
            </span>
            <span className="material-symbols-outlined text-base" aria-hidden="true">arrow_forward</span>
          </Link>
        </div>
      </section>

      {/* Sair — saiu do bottom nav mobile: ação destrutiva não divide barra com navegação */}
      <div className="section-card">
        <button
          onClick={sair}
          disabled={saindo}
          className="w-full flex items-center justify-center gap-2 px-4 min-h-[48px] rounded-xl text-sm font-medium text-error hover:bg-error/10 transition-colors"
        >
          <span className="material-symbols-outlined text-lg" aria-hidden="true">logout</span>
          {saindo ? 'Saindo...' : 'Sair da conta'}
        </button>
      </div>

      {trocandoNumero && (
        <TrocarNumero
          onFechar={() => setTrocandoNumero(false)}
          onTrocado={(numero) => {
            setUser((prev) => (prev ? { ...prev, whatsapp_number: numero } : prev))
            fetchWahaProfile()
          }}
        />
      )}

    </div>
  )
}

// --- Helper Components ---
interface ProfileFieldProps {
  icon: string
  label: string
  value: string
  /** Ação à direita (ex.: Trocar). */
  children?: React.ReactNode
}

const ProfileField: React.FC<ProfileFieldProps> = ({ icon, label, value, children }) => (
  <div className="flex items-center gap-3 p-3 bg-surface-container rounded-xl">
    <span className="material-symbols-outlined text-on-surface-variant text-lg" aria-hidden="true">{icon}</span>
    <div className="flex-1 min-w-0">
      <p className="text-xs text-on-surface-variant mb-0.5">{label}</p>
      <p className="text-sm font-medium text-on-surface tabular-nums break-words">{value}</p>
    </div>
    {children}
  </div>
)

export default Configuracoes
