import React, { useEffect } from 'react'

/** Tela inteira para quando o app abre e o servidor não responde. */
const SemConexao: React.FC<{ onTentar: () => void }> = ({ onTentar }) => {
  // A rede voltou: tenta sozinho.
  useEffect(() => {
    window.addEventListener('online', onTentar)
    return () => window.removeEventListener('online', onTentar)
  }, [onTentar])

  return (
    <main className="min-h-dvh flex flex-col items-center justify-center gap-4 bg-background px-6 text-center">
      <span className="material-symbols-outlined text-icone-xl text-on-surface-variant" aria-hidden="true">cloud_off</span>
      <h1 className="text-xl font-semibold text-on-surface">Sem conexão com o Rotina</h1>
      <p className="max-w-xs text-sm text-on-surface-variant">
        Confira a internet. Seus dados ficam no servidor e nada se perdeu.
      </p>
      <button onClick={onTentar} className="btn-primary min-h-[44px] mt-2">Tentar de novo</button>
    </main>
  )
}

export default SemConexao
