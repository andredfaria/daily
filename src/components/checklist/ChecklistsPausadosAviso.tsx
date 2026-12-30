import React from 'react'
import type { Checklist } from '../../types'

interface Props {
  checklists: Checklist[]
  retomandoId: string | null
  onRetomar: (c: Checklist, enviarAgora: boolean) => void
}

// Aviso de checklist pausado por falta de resposta, na Home e no topo da lista.
// Só entra o que a regra de inatividade pausou; sem nenhum, não aparece.
export const ChecklistsPausadosAviso: React.FC<Props> = ({ checklists, retomandoId, onRetomar }) => {
  const pausados = checklists.filter((c) => c.paused_by_inactivity)
  if (pausados.length === 0) return null

  return (
    <section
      className="glass-card rounded-2xl border border-warning/40 bg-warning/5 p-4 md:p-6"
      aria-label="Checklists pausados por falta de resposta"
    >
      <div className="flex items-start gap-4">
        <span aria-hidden="true" className="material-symbols-outlined text-warning flex-shrink-0">pause_circle</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-on-surface">
            {pausados.length === 1 ? 'Checklist pausado' : `${pausados.length} checklists pausados`} por falta de resposta
          </p>
          <p className="mt-1 text-xs text-on-surface-variant">
            Depois de 3 dias seguidos sem resposta, o envio para. Retome para voltar a receber a enquete.
          </p>
        </div>
      </div>

      <ul className="mt-4 divide-y divide-outline-variant/30">
        {pausados.map((c) => {
          const retomando = retomandoId === c.id
          return (
            <li key={c.id} className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="truncate text-sm font-medium text-on-surface" title={c.name}>{c.name}</span>
              <div className="flex gap-2 flex-shrink-0">
                <button
                  onClick={() => onRetomar(c, true)}
                  disabled={!!retomandoId}
                  className="btn-primary text-sm min-h-[44px] flex-1 sm:flex-none justify-center"
                >
                  {retomando ? (
                    <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <span aria-hidden="true" className="material-symbols-outlined text-icone-md">play_circle</span>
                  )}
                  Retomar e enviar agora
                </button>
                <button
                  onClick={() => onRetomar(c, false)}
                  disabled={!!retomandoId}
                  className="btn-ghost text-sm min-h-[44px] justify-center"
                  title="Retoma sem enviar; a próxima enquete sai no horário de sempre"
                >
                  Só retomar
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
