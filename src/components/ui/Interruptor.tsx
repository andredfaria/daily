import React from 'react'

interface Props {
  rotulo: string
  descricao?: string
  ligado: boolean
  onChange: (ligado: boolean) => void
  disabled?: boolean
}

/** Liga/desliga com rótulo. A linha inteira é a área de toque. */
const Interruptor: React.FC<Props> = ({ rotulo, descricao, ligado, onChange, disabled = false }) => (
  <button
    type="button"
    role="switch"
    aria-checked={ligado}
    disabled={disabled}
    onClick={() => onChange(!ligado)}
    className="w-full min-h-[44px] flex items-center justify-between gap-2 text-left rounded-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
  >
    <span>
      <span className="block text-sm font-medium text-on-surface">{rotulo}</span>
      {descricao && <span className="block text-xs text-on-surface-variant">{descricao}</span>}
    </span>
    <span
      aria-hidden="true"
      className={`relative w-10 h-5 rounded-full transition-colors duration-300 flex-shrink-0 ${ligado ? 'bg-tertiary' : 'bg-outline/40'}`}
    >
      <span className={`absolute top-0.5 w-4 h-4 bg-on-surface rounded-full shadow transition-all duration-300 ${ligado ? 'left-[22px]' : 'left-0.5'}`} />
    </span>
  </button>
)

export default Interruptor
