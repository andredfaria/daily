import React, { useCallback, useEffect, useRef, useState } from 'react'
import { checklistsApi, CreateChecklistPayload, UpdateChecklistPayload } from '../../api/checklists'
import type { Checklist, ChecklistDashboardData, ChecklistItemRecurrenceType, ChecklistRecurrenceType, ChecklistStatsEntry } from '../../types'
import { useToast } from '../../context/ToastContext'
import { SkeletonCard } from '../../components/ui/Skeleton'
import Modal from '../../components/ui/Modal'
import { ProgressBar } from '../../components/checklist/ProgressBar'
import { ChecklistCard } from '../../components/checklist/ChecklistCard'
import { ChecklistsPausadosAviso } from '../../components/checklist/ChecklistsPausadosAviso'
import { useRetomarChecklist } from '../../hooks/useRetomarChecklist'
import { LinhaItemHoje } from '../../components/checklist/LinhaItemHoje'
import { RECURRENCE_LABELS, ITEM_RECURRENCE_LABELS, DAYS_LABELS } from '../../components/checklist/constants'
import { separarItensColados } from '../../utils/checklistItem'
import {
  descreverEnvios,
  diasComEnvio,
  diasEfetivosDoItem,
  enviosDoDia,
  horaCurta,
  rotuloEfetivoDoItem,
  rotuloHorarios,
  MINIMO_ITENS_ENQUETE,
} from '../../utils/checklistDias'
import Select from '../../components/ui/Select'

interface FormItem {
  text: string
  recurrence_type: ChecklistItemRecurrenceType
  recurrence_days: number[]
  send_hour: number | null
  weekly_goal: number | null
  /** Só da tela: horário e meta semanal à mostra. */
  aberto?: boolean
}

const itemVazio = (): FormItem => ({ text: '', recurrence_type: 'inherit', recurrence_days: [], send_hour: null, weekly_goal: null })

const HORAS = Array.from({ length: 24 }, (_, h) => h)

// -------- Checklist Page --------
const ChecklistsLista: React.FC = () => {
  const { success, info: showInfo, error: showError } = useToast()

  const [checklists, setChecklists] = useState<Checklist[]>([])
  const [dashboard, setDashboard] = useState<ChecklistDashboardData | null>(null)
  const [stats, setStats] = useState<ChecklistStatsEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  // Which checklist is being edited (null = creating new)
  const [editTarget, setEditTarget] = useState<Checklist | null | 'new'>('new')
  const [showForm, setShowForm] = useState(false)

  // Form state
  const [formName, setFormName] = useState('')
  const [formItems, setFormItems] = useState<FormItem[]>([itemVazio(), itemVazio()])
  const [formSendTime, setFormSendTime] = useState(9)
  const [formReminderHour, setFormReminderHour] = useState<number | null>(null)
  const [formTimezone] = useState('America/Sao_Paulo')
  const [formRecurrenceType, setFormRecurrenceType] = useState<ChecklistRecurrenceType>('daily')
  const [formRecurrenceDays, setFormRecurrenceDays] = useState<number[]>([])

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<Checklist | null>(null)

  // Clear history confirm
  const [clearHistoryTarget, setClearHistoryTarget] = useState<Checklist | null>(null)

  // Send now
  const [sendingId, setSendingId] = useState<string | null>(null)
  // Duplicate
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null)

  const editorRef = useRef<HTMLDivElement>(null)

  const fetchData = useCallback(async () => {
    try {
      setLoading(true)
      const [list, dash, statsList] = await Promise.all([
        checklistsApi.get(),
        checklistsApi.dashboard(),
        checklistsApi.stats(),
      ])
      setChecklists(list)
      setDashboard(dash)
      setStats(statsList)
    } catch {
      showError('Erro ao carregar dados dos checklists.')
    } finally {
      setLoading(false)
    }
  }, [showError])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  // Editar a partir de um card lá embaixo leva o editor para a vista, como na Carteira.
  useEffect(() => {
    if (!showForm || !editorRef.current) return
    const semAnimacao = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    editorRef.current.scrollIntoView({ behavior: semAnimacao ? 'auto' : 'smooth', block: 'start' })
  }, [showForm, editTarget])

  // -------- Populate form when editing --------
  const openEdit = (c: Checklist) => {
    setEditTarget(c)
    setFormName(c.name)
    setFormItems(c.items.map((i) => ({
      text: i.text,
      recurrence_type: i.recurrence_type ?? 'inherit',
      recurrence_days: i.recurrence_days ?? [],
      send_hour: i.send_hour ?? null,
      weekly_goal: i.weekly_goal ?? null,
    })))
    setFormSendTime(c.send_time)
    setFormReminderHour(c.reminder_hour ?? null)
    setFormRecurrenceType(c.recurrence_type ?? 'daily')
    setFormRecurrenceDays(c.recurrence_days ?? [])
    setShowForm(true)
  }

  const openNew = () => {
    setEditTarget('new')
    setFormName('')
    setFormItems([itemVazio(), itemVazio()])
    setFormSendTime(9)
    setFormReminderHour(null)
    setFormRecurrenceType('daily')
    setFormRecurrenceDays([])
    setShowForm(true)
  }

  // -------- Item management --------
  const updateItem = (index: number, value: string) => {
    setFormItems((prev) => prev.map((item, i) => (i === index ? { ...item, text: value } : item)))
  }
  // Lista colada (bloco de notas, WhatsApp) vira um item por linha a partir do
  // campo atual, sobrescrevendo os vazios e criando os que faltam até 12.
  const colarItens = (index: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const linhas = separarItensColados(e.clipboardData.getData('text'))
    if (linhas.length < 2) return
    e.preventDefault()
    setFormItems((prev) => {
      const next = [...prev]
      let pos = index
      for (const linha of linhas) {
        while (pos < next.length && pos !== index && next[pos].text.trim()) pos++
        if (pos >= 12) break
        // O texto colado substitui o texto, preservando os dias já escolhidos.
        next[pos] = { ...next[pos], text: linha }
        pos++
      }
      return next
    })
  }
  const addItem = () => setFormItems((prev) => (prev.length < 12 ? [...prev, itemVazio()] : prev))
  const removeItem = (index: number) => {
    setFormItems((prev) => (prev.length > 2 ? prev.filter((_, i) => i !== index) : prev))
  }

  const toggleDay = (day: number) => {
    setFormRecurrenceDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()
    )
  }

  const mudarItem = (index: number, mudanca: Partial<FormItem>) => {
    setFormItems((prev) => prev.map((item, i) => (i === index ? { ...item, ...mudanca } : item)))
  }

  // Meta semanal maior que os dias em que a meta vale não tem como ser batida.
  const metaPossivel = (item: FormItem): number | null =>
    item.weekly_goal && Math.min(item.weekly_goal, diasEfetivosDoItem(item, { recurrence_type: formRecurrenceType, recurrence_days: formRecurrenceDays }).length)

  const toggleItemDay = (index: number, day: number) => {
    setFormItems((prev) => prev.map((item, i) => {
      if (i !== index) return item
      const dias = item.recurrence_days.includes(day)
        ? item.recurrence_days.filter((d) => d !== day)
        : [...item.recurrence_days, day].sort((a, b) => a - b)
      return { ...item, recurrence_days: dias }
    }))
  }

  // -------- Save --------
  const handleSave = async () => {
    const preenchidos = formItems.filter((i) => i.text.trim())
    const texts = preenchidos.map((i) => i.text.trim())
    if (texts.length < 2) { showError('Adicione pelo menos 2 itens.'); return }
    if (texts.length > 12) { showError('Máximo de 12 itens.'); return }
    if (new Set(texts.map((t) => t.toLowerCase())).size !== texts.length) {
      showError('Itens duplicados não são permitidos.'); return
    }
    if (formRecurrenceType === 'custom' && formRecurrenceDays.length === 0) {
      showError('Selecione ao menos um dia para recorrência personalizada.'); return
    }
    if (preenchidos.some((i) => i.recurrence_type === 'custom' && i.recurrence_days.length === 0)) {
      showError('Escolha ao menos um dia para cada meta personalizada.'); return
    }

    setSaving(true)
    try {
      const payload = {
        name: formName || 'Checklist Diário',
        send_time: formSendTime,
        reminder_hour: formReminderHour,
        timezone: formTimezone,
        recurrence_type: formRecurrenceType,
        recurrence_days: formRecurrenceType === 'custom' ? formRecurrenceDays : undefined,
        items: preenchidos.map((item) => ({
          text: item.text.trim(),
          recurrence_type: item.recurrence_type,
          recurrence_days: item.recurrence_type === 'custom' ? item.recurrence_days : null,
          send_hour: item.send_hour,
          weekly_goal: metaPossivel(item),
        })),
      }

      if (editTarget === 'new') {
        await checklistsApi.create(payload as CreateChecklistPayload)
        success('Checklist criado!')
      } else {
        await checklistsApi.update((editTarget as Checklist).id, payload as UpdateChecklistPayload)
        success('Checklist atualizado!')
      }
      setShowForm(false)
      await fetchData()
    } catch (err: any) {
      showError(err.response?.data?.error ?? 'Erro ao salvar checklist.')
    } finally {
      setSaving(false)
    }
  }

  // -------- Delete --------
  const handleDelete = async () => {
    if (!deleteTarget) return
    setSaving(true)
    try {
      await checklistsApi.delete(deleteTarget.id)
      success('Checklist excluído.')
      setDeleteTarget(null)
      await fetchData()
    } catch {
      showError('Erro ao excluir checklist.')
    } finally {
      setSaving(false)
    }
  }

  // -------- Clear history --------
  const handleClearHistory = async () => {
    if (!clearHistoryTarget) return
    setSaving(true)
    try {
      const { deleted } = await checklistsApi.clearHistory(clearHistoryTarget.id)
      success(deleted > 0 ? `Histórico limpo (${deleted} registros apagados).` : 'Nenhum histórico para limpar.')
      setClearHistoryTarget(null)
      await fetchData()
    } catch {
      showError('Erro ao limpar histórico.')
    } finally {
      setSaving(false)
    }
  }

  // -------- Send now --------
  const handleSendNow = async (c: Checklist, force = false) => {
    setSendingId(c.id)
    try {
      const { sent, reason } = await checklistsApi.sendNow(force, c.id)
      if (sent > 0) success(sent === 1 ? '1 meta enviada!' : `${sent} metas enviadas!`)
      else showInfo(`${reason ?? 'Nada para enviar agora'}.`)
      await fetchData()
    } catch (err: any) {
      showError(err.response?.data?.error ?? 'Erro ao enviar checklist.')
    } finally {
      setSendingId(null)
    }
  }

  // -------- Duplicate --------
  const handleDuplicate = async (c: Checklist) => {
    setDuplicatingId(c.id)
    try {
      const copia = await checklistsApi.duplicate(c.id)
      success(`Checklist duplicado: ${copia.name}`)
      await fetchData()
    } catch (err: any) {
      showError(err.response?.data?.error ?? 'Erro ao duplicar checklist.')
    } finally {
      setDuplicatingId(null)
    }
  }

  // -------- Retomar (pausado por falta de resposta) --------
  const { retomar, retomandoId } = useRetomarChecklist(fetchData)

  // -------- Loading state --------
  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
        {Array.from({ length: 3 }).map((_, i) => <SkeletonCard key={i} />)}
      </div>
    )
  }

  const dashChecklist = dashboard?.checklist
  const today = dashboard?.today
  const statsMap = new Map(stats.map((s) => [s.checklist_id, s]))
  // itemStats vem indexado por texto porque é assim que o backend casa item e
  // resposta (computeItemStats usa options.includes(text)). Renomear um item o
  // desliga do próprio histórico — mesma limitação que já existe no ranking.
  const statsPorTexto = new Map((dashboard?.itemStats ?? []).map((s) => [s.text, s]))

  // -------- Today's Poll Section --------
  const renderTodaySection = () => {
    if (!dashChecklist) return null
    const info = dashboard?.todayInfo
    if (!today) {
      if (info && info.count === 0) {
        return (
          <div className="glass-card rounded-2xl border border-warning/30 p-4 md:p-6 text-center">
            <span aria-hidden="true" className="material-symbols-outlined text-icone-xl text-warning mb-2 block">event_busy</span>
            <p className="text-on-surface font-semibold mb-1">Hoje não haverá envio</p>
            <p className="text-sm text-on-surface-variant mb-4">
              Nenhuma meta está ativa hoje. Ajuste os dias das metas para receber o checklist.
            </p>
            <button onClick={() => openEdit(dashChecklist)} className="btn-ghost mx-auto text-sm">
              <span aria-hidden="true" className="material-symbols-outlined text-icone-md">edit_calendar</span>
              Ajustar dias das metas
            </button>
          </div>
        )
      }
      return (
        <div className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6 text-center">
          <span aria-hidden="true" className="material-symbols-outlined text-icone-xl text-on-surface-variant mb-2 block">today</span>
          <p className="text-on-surface font-semibold mb-1">Nenhum envio hoje</p>
          <p className="text-sm text-on-surface-variant mb-4">
            {!info?.later.length ? (
              'O horário de hoje já passou. Envie agora para responder ainda hoje.'
            ) : info.reason === 'texto' ? (
              <>
                Hoje há <strong>1 meta ativa</strong>. Ela é enviada por mensagem às{' '}
                <strong>{horaCurta(info.later[0].hora)}</strong>; marque pelo app ou responda{' '}
                <code className="text-on-surface">/marcar</code>.
              </>
            ) : (
              <>
                O checklist <strong>{dashChecklist.name}</strong> será enviado {descreverEnvios(info.later)}.
              </>
            )}
          </p>
          <button
            onClick={() => handleSendNow(dashChecklist, false)}
            disabled={!!sendingId}
            className="btn-primary mx-auto"
          >
            {sendingId ? (
              <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
            ) : (
              <span aria-hidden="true" className="material-symbols-outlined text-icone-md">send</span>
            )}
            Enviar Agora
          </button>
        </div>
      )
    }

    const itensHoje = today.items ?? dashChecklist.items.map((i) => i.text)

    return (
      <div className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-xl font-semibold text-on-surface">Progresso de Hoje</h2>
            <p className="text-xs text-on-surface-variant">
              {dashChecklist.name} · {today.completed_count} de {today.total_count} concluídos
            </p>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-3xl font-semibold tracking-tight text-on-surface tabular-nums">{Math.round(today.completion_pct)}%</span>
            <button
              onClick={() => handleSendNow(dashChecklist, true)}
              disabled={!!sendingId}
              title="Reenviar checklist"
              aria-label="Reenviar checklist"
              className="w-11 h-11 rounded-lg flex items-center justify-center text-on-surface-variant hover:text-primary hover:bg-primary/10 transition-colors disabled:opacity-40"
            >
              {sendingId ? (
                <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
              ) : (
                <span aria-hidden="true" className="material-symbols-outlined text-icone-md">refresh</span>
              )}
            </button>
          </div>
        </div>
        <ProgressBar pct={today.completion_pct} />
        {itensHoje.length > 0 && (
          <div className="mt-4 space-y-2">
            {itensHoje.map((texto) => (
              <LinhaItemHoje
                key={texto}
                texto={texto}
                marcado={today.selected_options.includes(texto)}
                stat={statsPorTexto.get(texto)}
              />
            ))}
          </div>
        )}
        {!!info?.later.length && (
          <p className="mt-4 pt-4 border-t border-outline-variant/30 text-xs text-on-surface-variant">
            {info.later.map((g) => (
              <span key={g.hora} className="block">
                <span className="text-on-surface tabular-nums">Às {horaCurta(g.hora)}</span> · {g.itens.join(', ')}
              </span>
            ))}
          </p>
        )}
      </div>
    )
  }

  // -------- Editor --------
  const renderEditor = () => {
    const texts = formItems.map((i) => i.text.trim()).filter(Boolean)
    const validCount = texts.length
    const hasDuplicates = new Set(texts.map((t) => t.toLowerCase())).size !== validCount
    const isEdit = editTarget !== 'new'
    const configChecklist = { recurrence_type: formRecurrenceType, recurrence_days: formRecurrenceDays }
    const itensPreenchidos = formItems.filter((i) => i.text.trim())
    const diasComAlgumEnvio = diasComEnvio(itensPreenchidos, configChecklist)
    const enviosPorDia = [0, 1, 2, 3, 4, 5, 6].map((dia) => enviosDoDia(itensPreenchidos, configChecklist, formSendTime, dia))
    const variosHorarios = new Set(itensPreenchidos.map((i) => i.send_hour ?? formSendTime)).size > 1

    return (
      <div
        ref={editorRef}
        // scroll-mt compensa o header sticky, senão o topo do editor fica escondido
        className="scroll-mt-20 md:scroll-mt-24 glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6 animate-fadeIn"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-semibold text-on-surface">
            {isEdit ? 'Editar Checklist' : 'Novo Checklist'}
          </h2>
          <span className={`text-xs font-medium ${validCount > 12 ? 'text-error' : 'text-on-surface-variant'}`}>
            {validCount}/12 itens
          </span>
        </div>

        {/* Name */}
        <div className="mb-4">
          <label htmlFor="checklist-nome" className="label mb-1">Nome do Checklist</label>
          <input
            id="checklist-nome"
            className="input-field"
            value={formName}
            onChange={(e) => setFormName(e.target.value)}
            placeholder="Checklist Diário"
            maxLength={100}
          />
        </div>

        {/* Metas — cada uma tem a própria frequência */}
        <div className="flex items-center justify-between mb-1">
          <p className="label mb-0">Metas</p>
          <p className="text-xs text-on-surface-variant">Cada meta tem a própria frequência</p>
        </div>
        <div className="space-y-2 mb-4">
          {formItems.map((item, i) => (
            <div key={i} className="rounded-xl border border-outline-variant/40 bg-surface-container/20 p-2">
              <div className="flex items-center gap-2">
                <span className="text-xs text-on-surface-variant w-5 text-right">{i + 1}.</span>
                <input
                  className="input-field flex-1"
                  value={item.text}
                  onChange={(e) => updateItem(i, e.target.value)}
                  onPaste={(e) => colarItens(i, e)}
                  placeholder="Digite a meta..."
                  aria-label={`Item ${i + 1}`}
                  maxLength={255}
                />
                <button
                  onClick={() => removeItem(i)}
                  disabled={formItems.length <= 2}
                  aria-label={`Remover item ${i + 1}`}
                  className="w-11 h-11 rounded-lg flex items-center justify-center text-on-surface-variant hover:text-error hover:bg-error/10 transition-colors disabled:opacity-30"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-icone-md">close</span>
                </button>
              </div>

              <div className="mt-2 pl-8 pr-1 space-y-2">
                <div className="flex flex-wrap gap-2" role="group" aria-label={`Frequência da meta ${i + 1}`}>
                  {(Object.keys(ITEM_RECURRENCE_LABELS) as ChecklistItemRecurrenceType[]).map((tipo) => (
                    <button
                      key={tipo}
                      type="button"
                      onClick={() => mudarItem(i, { recurrence_type: tipo })}
                      aria-pressed={item.recurrence_type === tipo}
                      className={`px-2 min-h-[44px] rounded-lg text-xs font-semibold border transition-colors ${
                        item.recurrence_type === tipo
                          ? 'bg-primary/15 text-primary border-primary'
                          : 'bg-surface-container text-on-surface-variant border-outline-variant/30 hover:border-primary/50'
                      }`}
                    >
                      {ITEM_RECURRENCE_LABELS[tipo]}
                    </button>
                  ))}
                </div>

                {item.recurrence_type === 'custom' && (
                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 sm:max-w-sm" role="group" aria-label={`Dias da meta ${i + 1}`}>
                    {DAYS_LABELS.map((label, day) => (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleItemDay(i, day)}
                        aria-pressed={item.recurrence_days.includes(day)}
                        className={`min-h-[44px] rounded-lg text-xs font-semibold border transition-colors ${
                          item.recurrence_days.includes(day)
                            ? 'bg-primary/15 text-primary border-primary'
                            : 'bg-surface-container text-on-surface-variant border-outline-variant/30 hover:border-primary/50'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}

                {!item.aberto && item.send_hour === null && item.weekly_goal === null ? (
                  <button
                    type="button"
                    onClick={() => mudarItem(i, { aberto: true })}
                    aria-label={`Horário próprio e meta semanal da meta ${i + 1}`}
                    className="min-h-[44px] text-xs font-semibold text-primary hover:text-primary/80 cursor-pointer"
                  >
                    + Horário próprio e meta semanal
                  </button>
                ) : (
                <div className="flex flex-wrap gap-2">
                  <Select
                    variant="chip"
                    aria-label={`Horário da meta ${i + 1}`}
                    ativo={item.send_hour !== null}
                    value={item.send_hour === null ? '' : String(item.send_hour)}
                    onChange={(v) => mudarItem(i, { aberto: true, send_hour: v === '' ? null : Number(v) })}
                    options={[
                      { value: '', label: 'Horário padrão', icon: 'schedule' },
                      ...HORAS.map((h) => ({ value: String(h), label: `Às ${horaCurta(h)}`, icon: 'schedule' })),
                    ]}
                  />
                  <Select
                    variant="chip"
                    aria-label={`Meta semanal do item ${i + 1}`}
                    ativo={item.weekly_goal !== null}
                    value={String(metaPossivel(item) ?? '')}
                    onChange={(v) => mudarItem(i, { aberto: true, weekly_goal: v === '' ? null : Number(v) })}
                    options={[
                      { value: '', label: 'Sem meta semanal', icon: 'flag' },
                      ...diasEfetivosDoItem(item, configChecklist).map((_, n) => ({ value: String(n + 1), label: `${n + 1}x por semana`, icon: 'flag' })),
                    ]}
                  />
                </div>
                )}

                <p className="text-xs text-on-surface-variant">
                  Vale em: <strong className="text-on-surface">{rotuloEfetivoDoItem(item, configChecklist)}</strong>
                </p>
              </div>
            </div>
          ))}
        </div>

        {formItems.length < 12 && (
          <button onClick={addItem} className="btn-ghost text-sm mb-4">
            <span aria-hidden="true" className="material-symbols-outlined text-icone-md">add</span>
            Adicionar Meta
          </button>
        )}

        {hasDuplicates && (
          <p role="alert" className="text-xs text-error mb-4">Itens duplicados não são permitidos.</p>
        )}

        {/* Prévia da semana: mostra o efeito dos dias no envio */}
        <div className="mb-4 rounded-xl border border-outline-variant/40 bg-surface-container/30 p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <p className="label mb-0">Prévia da semana</p>
            <span className="text-xs text-on-surface-variant">1 meta = mensagem · {MINIMO_ITENS_ENQUETE}+ = enquete</span>
          </div>
          <div className="grid grid-cols-7 gap-1">
            {enviosPorDia.map((envios, dia) => {
              const qtd = envios.reduce((s, e) => s + e.qtd, 0)
              const temMensagem = envios.some((e) => e.qtd < MINIMO_ITENS_ENQUETE)
              const classe = qtd === 0
                ? 'bg-surface-container text-on-surface-variant border-outline-variant/30'
                : temMensagem
                  ? 'bg-warning/10 border-warning/30 text-warning'
                  : 'bg-tertiary/10 border-tertiary/30 text-tertiary'
              const titulo = qtd === 0
                ? 'Sem meta ativa — não envia'
                : envios.map((e) => `${horaCurta(e.hora)}: ${e.qtd < MINIMO_ITENS_ENQUETE ? '1 meta, por mensagem' : `${e.qtd} metas, enquete`}`).join(' · ')
              return (
                <div
                  key={dia}
                  title={titulo}
                  className={`rounded-lg py-2 text-center border ${classe}`}
                >
                  <div className="text-xs font-semibold">{DAYS_LABELS[dia]}</div>
                  <div className="text-sm font-semibold tabular-nums">{qtd}</div>
                </div>
              )
            })}
          </div>
          {variosHorarios && (
            <p className="mt-2 text-xs text-on-surface-variant">
              Uma enquete por horário: <strong className="text-on-surface tabular-nums">{rotuloHorarios(itensPreenchidos, formSendTime)}</strong>.
              Em amarelo, algum horário tem 1 meta só e vai por mensagem.
            </p>
          )}
          {!variosHorarios && itensPreenchidos.length > 0 && diasComAlgumEnvio.length < 7 && (
            <p className="mt-2 text-xs text-on-surface-variant">
              Dias em cinza não têm meta ativa. Dias em amarelo têm 1 meta e recebem mensagem em vez de enquete.
            </p>
          )}
        </div>

        {/* Send Time */}
        <div className="mb-4">
          <label htmlFor="checklist-horario" className="label mb-1">Horário de Envio</label>
          <Select
            id="checklist-horario"
            value={String(formSendTime)}
            onChange={(v) => {
              setFormSendTime(Number(v))
              // Lembrete antes do envio nunca sairia.
              if (formReminderHour !== null && formReminderHour <= Number(v)) setFormReminderHour(null)
            }}
            options={Array.from({ length: 24 }).map((_, h) => ({ value: String(h), label: `${String(h).padStart(2, '0')}:00`, icon: 'schedule' }))}
          />
          <p className="mt-1 text-xs text-on-surface-variant">Vale para as metas em “Horário padrão”.</p>
        </div>

        <div className="mb-4">
          <label htmlFor="checklist-lembrete" className="label mb-1">Lembrar do que falta</label>
          <Select
            id="checklist-lembrete"
            value={formReminderHour === null ? '' : String(formReminderHour)}
            onChange={(v) => setFormReminderHour(v === '' ? null : Number(v))}
            options={[
              { value: '', label: 'Não lembrar', icon: 'notifications_off' },
              ...Array.from({ length: 23 - formSendTime }).map((_, i) => {
                const h = formSendTime + 1 + i
                return { value: String(h), label: `${String(h).padStart(2, '0')}:00`, icon: 'notifications_active' }
              }),
            ]}
          />
          <p className="mt-1 text-xs text-on-surface-variant">
            Uma mensagem no WhatsApp com as metas ainda não marcadas. Se tudo já estiver feito, nada é enviado.
          </p>
        </div>

        {/* Recurrence — vira o padrão das metas que herdam */}
        <div className="mb-4">
          <label htmlFor="checklist-recorrencia" className="label mb-1">Dias padrão do checklist</label>
          <Select
            id="checklist-recorrencia"
            value={formRecurrenceType}
            onChange={setFormRecurrenceType}
            options={(Object.keys(RECURRENCE_LABELS) as ChecklistRecurrenceType[]).map((key) => ({ value: key, label: RECURRENCE_LABELS[key], icon: 'event_repeat' }))}
          />
          <p className="mt-1 text-xs text-on-surface-variant">
            Vale para as metas que estão em “Padrão do checklist”. Metas com dias próprios podem estender para outros dias.
          </p>
        </div>

        {formRecurrenceType === 'custom' && (
          <div className="mb-4">
            <p className="label mb-2">Dias padrão da semana</p>
            <div className="flex flex-wrap gap-2">
              {DAYS_LABELS.map((label, day) => (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleDay(day)}
                  aria-pressed={formRecurrenceDays.includes(day)}
                  className={`px-4 min-h-[44px] min-w-[44px] rounded-lg text-xs font-semibold border transition-colors ${
                    formRecurrenceDays.includes(day)
                      ? 'bg-primary/15 text-primary border-primary'
                      : 'bg-surface-container text-on-surface-variant border-outline-variant/30 hover:border-primary/50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center gap-4 pt-4 border-t border-outline-variant/30">
          <button
            onClick={handleSave}
            disabled={saving || validCount < 2 || validCount > 12 || hasDuplicates || !formName.trim()}
            className="btn-primary"
          >
            {saving ? (
              <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
            ) : (
              <span aria-hidden="true" className="material-symbols-outlined text-icone-md">save</span>
            )}
            {isEdit ? 'Salvar Checklist' : 'Criar Checklist'}
          </button>
          <button onClick={() => setShowForm(false)} className="btn-ghost text-sm">
            Cancelar
          </button>
        </div>
      </div>
    )
  }

  // -------- Main --------
  const ativos = checklists.filter((c) => c.is_active).length
  const renderChecklistCard = (c: Checklist) => (
    <ChecklistCard
      key={c.id}
      checklist={c}
      stats={statsMap.get(c.id)}
      onEdit={openEdit}
      onDuplicate={handleDuplicate}
      onDelete={setDeleteTarget}
      onClearHistory={setClearHistoryTarget}
      onSendNow={(cl) => handleSendNow(cl, false)}
      onReactivate={retomar}
      sending={sendingId === c.id}
      duplicating={duplicatingId === c.id}
      reactivating={retomandoId === c.id}
    />
  )

  return (
    <div className="space-y-6 md:space-y-8 animate-fadeIn">
      {/* Cabeçalho no padrão de Contas e Carteira: resumo à esquerda, ação à direita */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <p className="text-sm text-on-surface-variant tabular-nums">
          {ativos} {ativos === 1 ? 'ativo' : 'ativos'}
          {checklists.length > ativos && ` · ${checklists.length - ativos} pausado${checklists.length - ativos === 1 ? '' : 's'}`}
        </p>
        <button
          onClick={() => (showForm ? setShowForm(false) : openNew())}
          className="btn-primary justify-center w-full md:w-auto min-h-[44px]"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-icone-md">{showForm ? 'close' : 'add'}</span>
          {showForm ? 'Cancelar' : 'Novo Checklist'}
        </button>
      </div>

      {!showForm && (
        <ChecklistsPausadosAviso checklists={checklists} retomandoId={retomandoId} onRetomar={retomar} />
      )}

      {/* Editor (criar ou editar) */}
      {showForm && renderEditor()}

      {/* Estado vazio */}
      {!showForm && checklists.length === 0 && (
        <div className="glass-card rounded-2xl border border-outline-variant/50 p-8 text-center">
          <span aria-hidden="true" className="material-symbols-outlined text-icone-xl text-on-surface-variant mb-4 block">checklist</span>
          <h2 className="text-xl font-semibold text-on-surface mb-2">Nenhum checklist criado</h2>
          <p className="text-sm text-on-surface-variant mb-6">
            Crie um checklist para receber no WhatsApp e acompanhar seu progresso.
          </p>
          <button onClick={openNew} className="btn-primary mx-auto">
            <span aria-hidden="true" className="material-symbols-outlined text-icone-md">add</span>
            Criar Primeiro Checklist
          </button>
        </div>
      )}

      {checklists.length > 0 && (
        <>
          {checklists.length === 1 && !showForm && dashChecklist ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {renderChecklistCard(checklists[0])}
              {renderTodaySection()}
            </div>
          ) : (
            <>
              {/* Progresso de hoje do checklist mais recente */}
              {!showForm && dashChecklist && renderTodaySection()}

              <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
                {checklists.map(renderChecklistCard)}
              </div>
            </>
          )}
        </>
      )}

      <Modal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Excluir Checklist"
        description={`Tem certeza que deseja excluir "${deleteTarget?.name}"? Esta ação não pode ser desfeita.`}
        confirmLabel="Excluir"
        variant="danger"
        loading={saving}
      />

      <Modal
        isOpen={!!clearHistoryTarget}
        onClose={() => setClearHistoryTarget(null)}
        onConfirm={handleClearHistory}
        title="Limpar Histórico"
        description={`Tem certeza que deseja limpar todo o histórico de "${clearHistoryTarget?.name}"? Os envios salvos serão apagados, mas o checklist e seus itens continuam. Esta ação não pode ser desfeita.`}
        confirmLabel="Limpar"
        variant="danger"
        loading={saving}
      />
    </div>
  )
}

export default ChecklistsLista
