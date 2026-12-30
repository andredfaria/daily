import React from 'react'

/** O elemento dominante da tela: um número em 32px com o rótulo em cima. No máximo um por tela. */
export const Destaque: React.FC<{ rotulo: string; valor: React.ReactNode; children?: React.ReactNode; className?: string }> = ({
  rotulo, valor, children, className = '',
}) => (
  <div className={`min-w-0 ${className}`}>
    <p className="text-sm text-on-surface-variant">{rotulo}</p>
    <p className="text-3xl font-semibold tracking-tight tabular-nums text-on-surface">{valor}</p>
    {children && <p className="mt-1 text-xs tabular-nums text-on-surface-variant">{children}</p>}
  </div>
)

export default Destaque
