import React, { useId } from 'react'
import { createPortal } from 'react-dom'
import { useDialogo } from '../../hooks/useDialogo'

interface ModalProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: 'danger' | 'default'
  loading?: boolean
  /** Trava só o botão de confirmar (ex.: até digitar a confirmação). */
  confirmDisabled?: boolean
  /** Ícone material do topo; o padrão segue a variante. */
  icon?: string
  /** Conteúdo extra entre a descrição e os botões (ex.: um campo). */
  children?: React.ReactNode
}

const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  variant = 'default',
  loading = false,
  confirmDisabled = false,
  icon,
  children,
}) => {
  const id = useId()
  const painel = useDialogo<HTMLDivElement>(isOpen, onClose)

  if (!isOpen) return null

  // Vai direto para o <body>: dentro de um .glass-card o backdrop-filter vira
  // referência do position: fixed, e o modal ficava preso ao tamanho do card.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div
        ref={painel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-titulo`}
        aria-describedby={`${id}-texto`}
        className="relative glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6 w-full max-w-md shadow-2xl animate-fadeIn"
      >
        {/* Icon */}
        <div className={`
          w-12 h-12 rounded-full flex items-center justify-center mb-4
          ${variant === 'danger' ? 'bg-error-container' : 'bg-primary/20'}
        `}>
          <span aria-hidden="true" className={`material-symbols-outlined ${variant === 'danger' ? 'text-error' : 'text-primary'}`}>
            {icon ?? (variant === 'danger' ? 'delete' : 'help')}
          </span>
        </div>

        <h2 id={`${id}-titulo`} className="text-xl font-semibold text-on-surface mb-2">{title}</h2>
        <p id={`${id}-texto`} className="text-sm text-on-surface-variant mb-6">{description}</p>

        {children && <div className="-mt-2 mb-6">{children}</div>}

        <div className="flex justify-end gap-4">
          <button
            onClick={onClose}
            disabled={loading}
            className="btn-ghost min-h-[44px]"
          >
            {cancelLabel}
          </button>
          <button
            onClick={onConfirm}
            disabled={loading || confirmDisabled}
            className={`min-h-[44px] ${variant === 'danger' ? 'btn-danger' : 'btn-primary'}`}
          >
            {loading && (
              <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
            )}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

export default Modal
