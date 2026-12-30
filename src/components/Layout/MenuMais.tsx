import React from 'react'
import { createPortal } from 'react-dom'
import { NavLink } from 'react-router-dom'
import { useDialogo } from '../../hooks/useDialogo'
import type { NavItem } from './Sidebar'

interface Props {
  aberto: boolean
  onFechar: () => void
  itens: NavItem[]
}

/** Folha que sobe do rodapé com os destinos que não cabem na barra inferior. Só no celular. */
const MenuMais: React.FC<Props> = ({ aberto, onFechar, itens }) => {
  const painel = useDialogo<HTMLDivElement>(aberto, onFechar)
  if (!aberto) return null

  // Vai para o <body>: o backdrop-filter do cabeçalho viraria a referência do position: fixed.
  return createPortal(
    <div className="md:hidden fixed inset-0 z-50 flex items-end">
      <div className="absolute inset-0 bg-black/60" onClick={onFechar} />
      <div
        ref={painel}
        role="dialog"
        aria-modal="true"
        aria-label="Mais opções"
        className="relative w-full rounded-t-2xl bg-surface-container-low border-t border-outline-variant/50 px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] animate-fadeIn"
      >
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-xl font-semibold text-on-surface">Mais</h2>
          <button
            onClick={onFechar}
            aria-label="Fechar"
            className="w-11 h-11 -mr-2 flex items-center justify-center rounded-lg text-on-surface-variant hover:text-on-surface"
          >
            <span className="material-symbols-outlined text-icone-md" aria-hidden="true">close</span>
          </button>
        </div>
        <ul>
          {itens.map((item) => (
            <li key={item.path}>
              <NavLink
                to={item.path}
                end={item.exact}
                onClick={onFechar}
                className={({ isActive }) => `nav-link min-h-[48px] ${isActive ? 'active' : ''}`}
              >
                <span className="material-symbols-outlined text-icone-md" aria-hidden="true">{item.icon}</span>
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </div>
    </div>,
    document.body,
  )
}

export default MenuMais
