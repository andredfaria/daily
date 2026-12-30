import React from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useOnline } from '../../hooks/useOnline'
import Sidebar, { useNavItems } from './Sidebar'
import Header from './Header'

const BottomNav: React.FC = () => {
  // Só os quatro destinos do dia a dia; os outros viram atalhos no cabeçalho ou
  // entram na lista do ícone Mais. Com quatro células o rótulo cabe inteiro em 12px, sem abreviar.
  // Sem botão Sair: ação destrutiva não divide barra com navegação. Sair vive em Configurações.
  const navItems = useNavItems().filter((item) => item.mobile === 'barra')
  return (
    <nav aria-label="Principal" className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-surface-container-lowest border-t border-outline-variant/50 flex items-stretch pb-[env(safe-area-inset-bottom)] px-[env(safe-area-inset-left)]">
      {navItems.map((item) => (
        <NavLink
          key={item.path}
          to={item.path}
          end={item.exact}
          className={({ isActive }) =>
            `flex-1 flex flex-col items-center justify-center gap-1 py-2 text-xs font-medium transition-colors min-h-[56px] ${
              isActive ? 'text-primary' : 'text-on-surface-variant'
            }`
          }
        >
          {({ isActive }) => (
            <>
              <span
                aria-hidden="true"
                className="material-symbols-outlined text-icone-md"
                style={isActive ? { fontVariationSettings: "'FILL' 1" } : undefined}
              >
                {item.icon}
              </span>
              <span className="whitespace-nowrap">{item.label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}

const Layout: React.FC = () => {
  const online = useOnline()
  return (
    <div className="min-h-dvh bg-background flex pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <Sidebar />

      {/* Content area: no left margin on mobile, 220px on md+. min-w-0: sem ele, faixa com rolagem horizontal (filtros, índice) alarga a página inteira no mobile */}
      <div className="flex-1 min-w-0 md:ml-[220px] flex flex-col min-h-dvh">
        <Header />

        {!online && (
          <p role="status" className="flex items-center gap-2 px-4 md:px-8 py-2 bg-warning/15 text-sm text-warning">
            <span className="material-symbols-outlined text-icone-md" aria-hidden="true">cloud_off</span>
            Sem internet. Nada novo será salvo até a conexão voltar.
          </p>
        )}

        {/* Extra bottom padding on mobile to clear the bottom nav */}
        <main className="flex-1 p-4 md:p-8 pb-[calc(88px+env(safe-area-inset-bottom))] md:pb-8">
          {/* Toda página começa na mesma margem, a do título do cabeçalho. */}
          <div className="w-full max-w-[1440px]">
            <Outlet />
          </div>
        </main>

        <footer className="hidden md:block text-center text-xs text-on-surface-variant py-4 border-t border-outline-variant/20 select-none">
          Rotina v1.0.0 · Gestão do Dia a Dia
        </footer>
      </div>

      <BottomNav />
    </div>
  )
}

export default Layout
