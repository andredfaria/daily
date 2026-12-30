import React from 'react'
import type { AcaoToast } from '../../context/ToastContext'

type ToastType = 'success' | 'error' | 'info' | 'warning'

interface ToastProps {
  type: ToastType
  message: string
  acao?: AcaoToast
  exiting?: boolean
  onClose: () => void
}

const icons: Record<ToastType, string> = {
  success: 'check_circle',
  error: 'error',
  info: 'info',
  warning: 'warning',
}

const colors: Record<ToastType, { bg: string; icon: string; border: string }> = {
  success: {
    bg: 'bg-surface-container-high',
    icon: 'text-tertiary',
    border: 'border-tertiary/30',
  },
  error: {
    bg: 'bg-surface-container-high',
    icon: 'text-error',
    border: 'border-error/30',
  },
  info: {
    bg: 'bg-surface-container-high',
    icon: 'text-primary',
    border: 'border-primary/30',
  },
  warning: {
    bg: 'bg-surface-container-high',
    icon: 'text-warning',
    border: 'border-warning/30',
  },
}

const Toast: React.FC<ToastProps> = ({ type, message, acao, exiting, onClose }) => {
  const c = colors[type]

  return (
    <div
      className={`
        pointer-events-auto flex items-center gap-4 px-4 py-4 rounded-xl border
        shadow-2xl min-w-[280px] max-w-[min(24rem,calc(100vw-2rem))]
        ${c.bg} ${c.border}
        ${exiting ? 'animate-toast-out' : 'animate-toast-in'}
      `}
    >
      <span aria-hidden="true" className={`material-symbols-outlined text-icone-md flex-shrink-0 ${c.icon}`}>
        {icons[type]}
      </span>
      <p className="text-on-surface text-sm font-medium flex-1">{message}</p>
      {acao && (
        <button
          onClick={() => { acao.onClick(); onClose() }}
          className="min-h-[44px] -my-2 px-4 rounded-lg text-sm font-semibold text-primary hover:bg-primary/10 transition-colors flex-shrink-0 cursor-pointer"
        >
          {acao.rotulo}
        </button>
      )}
      <button
        onClick={onClose}
        aria-label="Fechar aviso"
        className="w-11 h-11 -my-2 -mr-4 flex items-center justify-center rounded-lg text-on-surface-variant hover:text-on-surface transition-colors flex-shrink-0 cursor-pointer"
      >
        <span aria-hidden="true" className="material-symbols-outlined text-icone-md">close</span>
      </button>
    </div>
  )
}

export default Toast
