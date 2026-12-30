import React from 'react'

interface Props extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children'> {
  icone: string
  /** Lido pelo leitor de tela e mostrado ao passar o mouse. */
  rotulo: string
  perigo?: boolean
}

/** Botão só de ícone, 44×44, das linhas de lista e dos cabeçalhos de card. */
const BotaoIcone: React.FC<Props> = ({ icone, rotulo, perigo = false, className = '', ...resto }) => (
  <button
    type="button"
    aria-label={rotulo}
    title={rotulo}
    className={`w-11 h-11 shrink-0 flex items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container-high transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-default ${
      perigo ? 'hover:text-error' : 'hover:text-primary'
    } ${className}`}
    {...resto}
  >
    <span className="material-symbols-outlined text-icone-md" aria-hidden="true">{icone}</span>
  </button>
)

export default BotaoIcone
