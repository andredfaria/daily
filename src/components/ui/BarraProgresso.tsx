import React from 'react'

interface Props {
  /** 0 a 100; acima disso a barra só enche. */
  pct: number
  rotulo: string
  cor?: 'primary' | 'tertiary' | 'warning' | 'error'
}

const CORES = { primary: 'bg-primary', tertiary: 'bg-tertiary', warning: 'bg-warning', error: 'bg-error' }

const BarraProgresso: React.FC<Props> = ({ pct, rotulo, cor = 'primary' }) => {
  const largura = Math.max(0, Math.min(100, Math.round(pct)))
  return (
    <div
      className="h-1.5 rounded-full bg-surface-container-high overflow-hidden"
      role="progressbar"
      aria-valuenow={largura}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={rotulo}
    >
      <div className={`h-full rounded-full transition-all duration-300 ${CORES[cor]}`} style={{ width: `${largura}%` }} />
    </div>
  )
}

export default BarraProgresso
