import React from 'react'

interface Props {
  icone: string
  titulo: string
  children?: React.ReactNode
}

/** Tela ou lista sem nada ainda: diz o que é e, em `children`, como começar. */
const EstadoVazio: React.FC<Props> = ({ icone, titulo, children }) => (
  <div className="glass-card rounded-2xl border border-outline-variant/50 px-6 py-8 text-center">
    <span className="material-symbols-outlined text-icone-xl text-on-surface-variant mb-4 block" aria-hidden="true">{icone}</span>
    <h2 className="text-xl font-semibold text-on-surface mb-1">{titulo}</h2>
    {children && <div className="text-sm text-on-surface-variant max-w-md mx-auto">{children}</div>}
  </div>
)

export default EstadoVazio
