import React, { createContext, useCallback, useContext, useState } from 'react'
import Toast from '../components/ui/Toast'

type ToastType = 'success' | 'error' | 'info' | 'warning'

/** Botão dentro do toast (ex.: Desfazer). Tocar executa e fecha. */
export interface AcaoToast {
  rotulo: string
  onClick: () => void
}

interface ToastMessage {
  id: string
  type: ToastType
  message: string
  acao?: AcaoToast
  exiting?: boolean
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastType, acao?: AcaoToast) => void
  success: (message: string, acao?: AcaoToast) => void
  error: (message: string) => void
  info: (message: string) => void
  warning: (message: string) => void
}

const DURACAO = 3000
/** Com botão, tempo de ler, decidir e tocar. */
const DURACAO_COM_ACAO = 8000

const ToastContext = createContext<ToastContextValue | null>(null)

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastMessage[]>([])

  const removeToast = useCallback((id: string) => {
    setToasts((prev) =>
      prev.map((t) => (t.id === id ? { ...t, exiting: true } : t)),
    )
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 300)
  }, [])

  const showToast = useCallback(
    (message: string, type: ToastType = 'info', acao?: AcaoToast) => {
      const id = Math.random().toString(36).slice(2)
      setToasts((prev) => [...prev, { id, type, message, acao }])
      setTimeout(() => removeToast(id), acao ? DURACAO_COM_ACAO : DURACAO)
    },
    [removeToast],
  )

  const success = useCallback((msg: string, acao?: AcaoToast) => showToast(msg, 'success', acao), [showToast])
  const error = useCallback((msg: string) => showToast(msg, 'error'), [showToast])
  const info = useCallback((msg: string) => showToast(msg, 'info'), [showToast])
  const warning = useCallback((msg: string) => showToast(msg, 'warning'), [showToast])

  return (
    <ToastContext.Provider value={{ showToast, success, error, info, warning }}>
      {children}
      {/* No celular fica acima da barra inferior, para o botão não disputar toque com ela. */}
      <div
        className="fixed bottom-[calc(76px+env(safe-area-inset-bottom))] md:bottom-8 right-4 md:right-8 z-50 flex flex-col items-end gap-4 pointer-events-none"
        role="status"
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <Toast
            key={toast.id}
            type={toast.type}
            message={toast.message}
            acao={toast.acao}
            exiting={toast.exiting}
            onClose={() => removeToast(toast.id)}
          />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export const useToast = (): ToastContextValue => {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}
