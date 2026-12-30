import React from 'react'
import type { Checklist, ChecklistStatsEntry } from '../../types'
import { RECURRENCE_LABELS, DAYS_LABELS } from './constants'
import { horaCurta, rotuloDias, rotuloHorarios, diasEfetivosDoItem } from '../../utils/checklistDias'

interface ChecklistCardProps {
  checklist: Checklist
  stats?: ChecklistStatsEntry
  onEdit: (c: Checklist) => void
  onDuplicate: (c: Checklist) => void
  onDelete: (c: Checklist) => void
  onClearHistory: (c: Checklist) => void
  onSendNow: (c: Checklist) => void
  onReactivate: (c: Checklist, enviarAgora: boolean) => void
  sending: boolean
  duplicating: boolean
  reactivating: boolean
}

const MiniStat: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="text-center">
    <div className="text-sm font-bold text-on-surface tabular-nums">{value}</div>
    <div className="text-[11px] text-on-surface-variant">{label}</div>
  </div>
)

// Mesmo desenho dos botões de ação do card de Contas: 44px de área de toque.
const ACAO = 'w-11 h-11 flex items-center justify-center rounded-lg hover:bg-surface-container-high transition-colors text-on-surface-variant cursor-pointer disabled:opacity-40'

export const ChecklistCard: React.FC<ChecklistCardProps> = ({ checklist, stats, onEdit, onDuplicate, onDelete, onClearHistory, onSendNow, onReactivate, sending, duplicating, reactivating }) => {
  const recLabel = RECURRENCE_LABELS[checklist.recurrence_type] ?? 'Todos os dias'
  const customDays = checklist.recurrence_type === 'custom' && checklist.recurrence_days
    ? checklist.recurrence_days.map((d) => DAYS_LABELS[d]).join(', ')
    : null
  const ativo = checklist.is_active

  return (
    <div
      className={`glass-card rounded-2xl border p-5 transition-all duration-200 ${
        ativo ? 'border-outline-variant/50 hover:border-primary/30' : 'border-outline-variant/20'
      }`}
    >
      {/* Identidade + ações */}
      <div className="flex items-start gap-3">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${ativo ? 'bg-primary/15' : 'bg-outline/15'}`}>
          <span aria-hidden="true" className={`material-symbols-outlined text-lg ${ativo ? 'text-primary' : 'text-outline'}`}>checklist</span>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-sm font-semibold text-on-surface leading-tight truncate pt-2" title={checklist.name}>
              {checklist.name}
            </h2>
            <div className="flex items-center gap-0.5 flex-shrink-0 -mt-1 -mr-1.5">
              <button onClick={() => onEdit(checklist)} className={`${ACAO} hover:text-primary`} title="Editar" aria-label="Editar checklist">
                <span aria-hidden="true" className="material-symbols-outlined text-base">edit</span>
              </button>
              <button
                onClick={() => onDuplicate(checklist)}
                disabled={duplicating}
                className={`${ACAO} hover:text-primary disabled:opacity-40`}
                title="Duplicar"
                aria-label="Duplicar checklist"
              >
                {duplicating ? (
                  <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                ) : (
                  <span aria-hidden="true" className="material-symbols-outlined text-base">content_copy</span>
                )}
              </button>
              <button onClick={() => onClearHistory(checklist)} className={`${ACAO} hover:text-error`} title="Limpar histórico" aria-label="Limpar histórico do checklist">
                <span aria-hidden="true" className="material-symbols-outlined text-base">restart_alt</span>
              </button>
              <button onClick={() => onDelete(checklist)} className={`${ACAO} hover:text-error`} title="Excluir" aria-label="Excluir checklist">
                <span aria-hidden="true" className="material-symbols-outlined text-base">delete</span>
              </button>
            </div>
          </div>
          <p className="text-xs text-on-surface-variant mt-0.5">
            {checklist.items.length} {checklist.items.length === 1 ? 'item' : 'itens'} · às{' '}
            {rotuloHorarios(checklist.items, checklist.send_time)}
            {checklist.reminder_hour != null && ` · lembrete às ${String(checklist.reminder_hour).padStart(2, '0')}h`}
          </p>
        </div>
      </div>

      {/* Selos */}
      <div className="flex flex-wrap items-center gap-1.5 mt-3">
        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary">
          Padrão: {customDays ?? recLabel}
        </span>
        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1 ${
          ativo ? 'bg-tertiary/15 text-tertiary' : 'bg-outline/15 text-on-surface-variant'
        }`}>
          <span className={`w-1.5 h-1.5 rounded-full ${ativo ? 'bg-tertiary' : 'bg-outline'}`} />
          {ativo ? 'Ativo' : 'Pausado'}
        </span>
      </div>

      {checklist.paused_by_inactivity && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-warning">
          <span aria-hidden="true" className="material-symbols-outlined text-base leading-4">info</span>
          Pausado após 3 dias seguidos sem resposta. Retome para voltar a receber.
        </p>
      )}

      {/* Frequência de resposta */}
      <div className={`flex items-center justify-around py-3 mt-4 rounded-xl bg-surface-container/60 border border-outline-variant/30 ${ativo ? '' : 'opacity-85'}`}>
        <MiniStat label="Semana" value={stats ? `${stats.week_count}/${stats.week_expected}` : '–'} />
        <MiniStat label="Mês" value={stats ? `${stats.month_count}/${stats.month_expected}` : '–'} />
        <MiniStat label="Total" value={stats ? `${stats.total_count}` : '0'} />
      </div>

      {/* Itens */}
      <div className="flex flex-wrap gap-1.5 mt-3">
        {checklist.items.slice(0, 4).map((item) => {
          const proprio = [
            item.recurrence_type && item.recurrence_type !== 'inherit' ? rotuloDias(diasEfetivosDoItem(item, checklist)) : null,
            item.send_hour != null && item.send_hour !== checklist.send_time ? horaCurta(item.send_hour) : null,
            item.weekly_goal ? `${item.weekly_goal}x por semana` : null,
          ].filter(Boolean).join(' · ')
          return (
            <span
              key={item.id}
              title={proprio ? `${item.text} · ${proprio}` : item.text}
              className="text-[11px] px-2 py-0.5 rounded-full bg-surface-container border border-outline-variant/30 text-on-surface-variant max-w-full truncate"
            >
              {item.text}
              {proprio && <span className="text-primary"> · {proprio}</span>}
            </span>
          )
        })}
        {checklist.items.length > 4 && (
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-surface-container border border-outline-variant/30 text-on-surface-variant">
            +{checklist.items.length - 4} mais
          </span>
        )}
      </div>

      {/* Ação principal: pausado retoma (com ou sem envio), ativo envia agora */}
      <div className="mt-4 pt-3 border-t border-outline-variant/30">
        {ativo ? (
          <button onClick={() => onSendNow(checklist)} disabled={sending} className="btn-ghost text-sm w-full justify-center min-h-[44px]">
            {sending ? (
              <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
            ) : (
              <span aria-hidden="true" className="material-symbols-outlined text-lg">send</span>
            )}
            Enviar agora
          </button>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              onClick={() => onReactivate(checklist, true)}
              disabled={reactivating}
              className="btn-primary text-sm flex-1 justify-center min-h-[44px]"
            >
              {reactivating ? (
                <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
              ) : (
                <span aria-hidden="true" className="material-symbols-outlined text-lg">play_circle</span>
              )}
              Retomar e enviar agora
            </button>
            <button
              onClick={() => onReactivate(checklist, false)}
              disabled={reactivating}
              className="btn-ghost text-sm justify-center min-h-[44px]"
              title="Retoma sem enviar; a próxima enquete sai no horário de sempre"
            >
              Só retomar
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
