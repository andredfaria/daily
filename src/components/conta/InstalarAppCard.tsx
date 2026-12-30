import React, { useSyncExternalStore } from 'react'
import { useToast } from '../../context/ToastContext'
import { assinarInstalacao, formaAtual, instalar } from '../../utils/instalacao'

/** Convite para pôr o Rotina na tela de início. Some quando já está instalado ou o navegador não permite. */
const InstalarAppCard: React.FC = () => {
  const forma = useSyncExternalStore(assinarInstalacao, formaAtual)
  const { success } = useToast()
  if (forma !== 'botao' && forma !== 'iphone') return null

  const aoInstalar = async () => {
    if (await instalar()) success('Rotina instalado! Procure o ícone na tela de início.')
  }

  return (
    <section className="section-card" aria-labelledby="instalar-titulo">
      <div className="flex items-center gap-2 mb-2">
        <span className="material-symbols-outlined text-primary" aria-hidden="true">install_mobile</span>
        <h2 id="instalar-titulo" className="text-xl font-semibold text-on-surface">Instalar o app</h2>
      </div>
      <p className="text-sm text-on-surface-variant mb-4">Abra o Rotina direto da tela de início, sem a barra do navegador.</p>
      {forma === 'botao' ? (
        <button onClick={aoInstalar} className="btn-secondary min-h-[44px] w-full justify-center">
          <span className="material-symbols-outlined text-icone-md" aria-hidden="true">download</span>
          Instalar
        </button>
      ) : (
        <ol className="list-decimal pl-6 space-y-2 text-sm text-on-surface">
          <li>Abra o Rotina no Safari e toque em Compartilhar.</li>
          <li>Escolha “Adicionar à Tela de Início”.</li>
          <li>Entre com o seu número uma vez: o app instalado guarda a própria sessão.</li>
        </ol>
      )}
    </section>
  )
}

export default InstalarAppCard
