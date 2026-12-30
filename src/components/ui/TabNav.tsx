import React, { useEffect, useRef } from 'react'
import { NavLink, useLocation } from 'react-router-dom'

export interface TabItem {
  to: string
  label: string
  icon: string
}

// Barra de abas das páginas com análise. O estado ativo vem da URL via NavLink —
// sem useState, e por isso sobrevive a recarregar a página.
const TabNav: React.FC<{ tabs: TabItem[] }> = ({ tabs }) => {
  const nav = useRef<HTMLElement>(null)
  const { pathname } = useLocation()

  // No celular as últimas abas ficam fora da tela: a ativa é trazida para o meio.
  useEffect(() => {
    const centralizar = () => {
      const barra = nav.current
      const ativa = barra?.querySelector<HTMLElement>('[aria-current="page"]')
      if (!barra || !ativa) return
      const desvio = ativa.getBoundingClientRect().left - barra.getBoundingClientRect().left
      barra.scrollLeft += desvio - (barra.clientWidth - ativa.clientWidth) / 2
    }
    centralizar()
    // Sem a fonte de ícones cada aba mede a largura do nome do ícone, e a conta sai errada.
    void document.fonts?.ready.then(centralizar)
  }, [pathname])

  return (
    <nav ref={nav} className="-mx-4 px-4 md:mx-0 md:px-0 flex gap-2 overflow-x-auto no-scrollbar" aria-label="Seções da página">
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          className={({ isActive }) =>
            `flex items-center gap-2 flex-shrink-0 min-h-[44px] px-4 rounded-full text-sm font-medium transition-colors ${
              isActive
                ? 'bg-primary/15 text-primary'
                : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
            }`
          }
        >
          <span className="material-symbols-outlined text-icone-md" aria-hidden="true">{tab.icon}</span>
          {tab.label}
        </NavLink>
      ))}
    </nav>
  )
}

export default TabNav
