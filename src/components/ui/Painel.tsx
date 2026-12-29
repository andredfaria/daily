import React, { useId } from 'react'
import { createPortal } from 'react-dom'
import { useDialogo } from '../../hooks/useDialogo'
import BotaoIcone from './BotaoIcone'

interface Props {
  titulo: string
  subtitulo?: React.ReactNode
  onFechar: () => void
  children: React.ReactNode
}

/**
 * Janela com conteúdo livre: folha que sobe do rodapé no celular, centralizada
 * no computador. Para perguntas de sim ou não, use o Modal. Existe só enquanto
 * está aberta — quem usa é que monta e desmonta.
 */
const Painel: React.FC<Props> = ({ titulo, subtitulo, onFechar, children }) => {
  const id = useId()
  const painel = useDialogo<HTMLDivElement>(true, onFechar)

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onFechar} />
      <div
        ref={painel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-titulo`}
        className="relative w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl sm:rounded-2xl bg-surface-container-low border border-outline-variant/50 px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl animate-fadeIn"
      >
        <div className="flex items-start gap-3 mb-4">
          <div className="flex-1 min-w-0 pt-1.5">
            <h2 id={`${id}-titulo`} className="text-lg font-semibold text-on-surface break-words">{titulo}</h2>
            {subtitulo && <p className="text-sm text-on-surface-variant tabular-nums">{subtitulo}</p>}
          </div>
          <BotaoIcone icone="close" rotulo="Fechar" className="-mr-2" onClick={onFechar} />
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

export default Painel
