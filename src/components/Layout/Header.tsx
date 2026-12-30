import React, { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import MenuMais from './MenuMais'
import { useNavItems, type NavItem } from './Sidebar'

// Resolvido por prefixo porque as páginas com aba têm sub-rota (/contas/lista).
// A aba corrente não entra no título — a TabNav logo abaixo já a mostra.
// A ordem importa: /contas/nova precisa ser testada antes de /contas.
const pageTitles: { prefix: string; title: string }[] = [
  { prefix: '/contas/nova', title: 'Nova Conta' },
  { prefix: '/contas', title: 'Minhas Contas' },
  { prefix: '/gastos/importar', title: 'Importar extrato' },
  { prefix: '/gastos', title: 'Meus Gastos' },
  { prefix: '/planejamento', title: 'Planejamento' },
  { prefix: '/ativos', title: 'Meus Ativos' },
  { prefix: '/checklists/lembretes', title: 'Lembretes' },
  { prefix: '/checklists/medidas', title: 'Medidas' },
  { prefix: '/checklists/notas', title: 'Notas' },
  { prefix: '/checklists', title: 'Checklists' },
  { prefix: '/diario', title: 'Diário' },
  { prefix: '/notificacoes', title: 'Notificações' },
  { prefix: '/configuracoes', title: 'Configurações' },
  { prefix: '/como-usar', title: 'Como usar' },
  { prefix: '/admin', title: 'Admin' },
]

const ITEM_AJUDA: NavItem = { path: '/como-usar', label: 'Como usar', icon: 'help', mobile: 'mais' }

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
    aria-hidden="true"
    className="material-symbols-outlined text-[22px]"
    style={ativo ? { fontVariationSettings: "'FILL' 1" } : undefined}
  >
    {icon}
  </span>
)

const Header: React.FC = () => {
  const location = useLocation()
  const [maisAberto, setMaisAberto] = useState(false)
  // No celular, Ativos, Avisos, Ajustes e Admin saem da barra inferior e ficam aqui,
  // e o resto (com a ajuda) abre pelo ícone Mais. No desktop a Sidebar já mostra
  // todos, então só o help aparece.
  const itens = useNavItems()
  const atalhos = itens.filter((item) => item.mobile === 'topo')
  const noMais = [...itens.filter((item) => item.mobile === 'mais'), ITEM_AJUDA]
  const maisAtivo = noMais.some((item) => location.pathname.startsWith(item.path))

  const title =
    location.pathname === '/'
      ? 'Home'
      : location.pathname.includes('/editar')
        ? 'Editar Conta'
        : pageTitles.find((p) => location.pathname.startsWith(p.prefix))?.title ?? 'Rotina'

  // A aba do navegador e o leitor de tela dizem em que tela a pessoa está.
  useEffect(() => {
    document.title = title === 'Home' || title === 'Rotina' ? 'Rotina' : `${title} · Rotina`
    return () => { document.title = 'Rotina' }
  }, [title])

  return (
    <header className="sticky top-0 z-30 bg-surface-container-lowest/80 backdrop-blur-xl border-b border-outline-variant/30 pl-4 pr-1.5 md:px-6 h-14 md:h-16 flex items-center gap-2 md:gap-3">
      <h1 className="flex-1 min-w-0 truncate text-sm md:text-base font-semibold text-on-surface">{title}</h1>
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
        <button
          type="button"
          onClick={() => setMaisAberto(true)}
          aria-label="Mais opções"
          aria-haspopup="dialog"
          aria-expanded={maisAberto}
          className={`md:hidden ${classeAtalho({ isActive: maisAtivo })}`}
        >
          <IconeAtalho icon="apps" ativo={maisAtivo} />
        </button>
        <NavLink
          to={ITEM_AJUDA.path}
          className={(estado) => `max-md:hidden ${classeAtalho(estado)}`}
          title={ITEM_AJUDA.label}
          aria-label="Como usar o Rotina"
        >
          {({ isActive }) => <IconeAtalho icon={ITEM_AJUDA.icon} ativo={isActive} />}
        </NavLink>
      </nav>
      <MenuMais aberto={maisAberto} onFechar={() => setMaisAberto(false)} itens={noMais} />
    </header>
  )
}

export default Header
