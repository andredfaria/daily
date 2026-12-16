import React from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useNavItems } from './Sidebar'

// Resolvido por prefixo porque as páginas com aba têm sub-rota (/contas/lista).
// A aba corrente não entra no título — a TabNav logo abaixo já a mostra.
// A ordem importa: /contas/nova precisa ser testada antes de /contas.
const pageTitles: { prefix: string; title: string }[] = [
  { prefix: '/contas/nova', title: 'Nova Conta' },
  { prefix: '/contas', title: 'Minhas Contas' },
  { prefix: '/gastos', title: 'Meus Gastos' },
  { prefix: '/ativos', title: 'Meus Ativos' },
  { prefix: '/checklists', title: 'Checklists' },
  { prefix: '/notificacoes', title: 'Notificações' },
  { prefix: '/configuracoes', title: 'Configurações' },
  { prefix: '/como-usar', title: 'Como usar' },
  { prefix: '/admin', title: 'Admin' },
]

// Botão de ícone 44×44 do cabeçalho; o atalho da tela aberta fica em primary sobre
// surface-container-high com o ícone preenchido, como o item ativo da Sidebar.
const classeAtalho = ({ isActive }: { isActive: boolean }) =>
  `w-11 h-11 flex items-center justify-center rounded-xl transition-colors ${
    isActive
      ? 'text-primary bg-surface-container-high'
      : 'text-on-surface-variant hover:text-primary hover:bg-surface-container-high'
  }`

const IconeAtalho: React.FC<{ icon: string; ativo: boolean }> = ({ icon, ativo }) => (
  <span
    className="material-symbols-outlined text-[22px]"
    style={ativo ? { fontVariationSettings: "'FILL' 1" } : undefined}
  >
    {icon}
  </span>
)

const Header: React.FC = () => {
  const location = useLocation()
  // No celular, Ativos, Avisos, Ajustes e Admin saem da barra inferior e ficam aqui.
  // No desktop a Sidebar já mostra todos, então só o help aparece.
  const atalhos = useNavItems().filter((item) => item.mobile === 'topo')

  const title =
    location.pathname === '/'
      ? 'Home'
      : location.pathname.includes('/editar')
        ? 'Editar Conta'
        : pageTitles.find((p) => location.pathname.startsWith(p.prefix))?.title ?? 'Rotina'

  return (
    <header className="sticky top-0 z-30 bg-surface-container-lowest/80 backdrop-blur-xl border-b border-outline-variant/30 pl-4 pr-1.5 md:px-6 h-14 md:h-16 flex items-center gap-2 md:gap-3">
      <h2 className="flex-1 min-w-0 truncate text-sm md:text-base font-semibold text-on-surface">{title}</h2>
      <nav aria-label="Atalhos" className="flex items-center shrink-0 md:-mr-2">
        {atalhos.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.exact}
            className={(estado) => `md:hidden ${classeAtalho(estado)}`}
            title={item.label}
            aria-label={item.label}
          >
            {({ isActive }) => <IconeAtalho icon={item.icon} ativo={isActive} />}
          </NavLink>
        ))}
        <NavLink to="/como-usar" className={classeAtalho} title="Como usar" aria-label="Como usar o Rotina">
          {({ isActive }) => <IconeAtalho icon="help" ativo={isActive} />}
        </NavLink>
      </nav>
    </header>
  )
}

export default Header
