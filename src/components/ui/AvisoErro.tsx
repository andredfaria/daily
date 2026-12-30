import React from 'react'

/** Falha ao carregar uma tela, com a saída ao lado. */
const AvisoErro: React.FC<{ texto: string; onTentar: () => void }> = ({ texto, onTentar }) => (
  <div role="alert" className="glass-card rounded-2xl border border-error/30 p-4 md:p-6 flex items-center gap-4">
    <span className="material-symbols-outlined text-error" aria-hidden="true">error</span>
    <p className="text-sm text-on-surface flex-1">{texto}</p>
    <button onClick={onTentar} className="btn-ghost min-h-[44px]">Tentar de novo</button>
  </div>
)

export default AvisoErro
