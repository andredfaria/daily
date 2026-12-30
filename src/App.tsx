import React from 'react'
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom'
import { ToastProvider } from './context/ToastContext'
import { AuthProvider, useAuth } from './context/AuthContext'
import Layout from './components/Layout/Layout'
import SemConexao from './components/Layout/SemConexao'
import Home from './pages/Home'
import ContasShell from './pages/contas/ContasShell'
import ContasLista from './pages/contas/ContasLista'
import ContasAnalise from './pages/contas/ContasAnalise'
import ContasHistorico from './pages/contas/ContasHistorico'
import Gastos from './pages/gastos/Gastos'
import ImportarExtrato from './pages/gastos/ImportarExtrato'
import ComoUsar from './pages/ComoUsar'
import BillForm from './pages/BillForm'
import Notificacoes from './pages/Notificacoes'
import Configuracoes from './pages/Configuracoes'
import Login from './pages/Login'
import Onboarding from './pages/Onboarding'
import Convite from './pages/Convite'
import ChecklistsShell from './pages/checklists/ChecklistsShell'
import ChecklistsLista from './pages/checklists/ChecklistsLista'
import ChecklistsAnalise from './pages/checklists/ChecklistsAnalise'
import Medidas from './pages/checklists/Medidas'
import Notas from './pages/checklists/Notas'
import AtivosShell from './pages/ativos/AtivosShell'
import AtivosCarteira from './pages/ativos/AtivosCarteira'
import AtivosAnalise from './pages/ativos/AtivosAnalise'
import RendaFixa from './pages/ativos/RendaFixa'
import Proventos from './pages/ativos/Proventos'
import Imposto from './pages/ativos/Imposto'
import PlanejamentoShell from './pages/planejamento/PlanejamentoShell'
import Saldo from './pages/planejamento/Saldo'
import Economias from './pages/planejamento/Economias'
import Assinaturas from './pages/planejamento/Assinaturas'
import Lembretes from './pages/checklists/Lembretes'
import Diario from './pages/rotina/Diario'
import AdminShell from './pages/admin/AdminShell'
import AdminGeral from './pages/admin/AdminGeral'
import AdminUsuarios from './pages/admin/AdminUsuarios'
import AdminUsuario from './pages/admin/AdminUsuario'
import AdminMensagens from './pages/admin/AdminMensagens'
import AdminErros from './pages/admin/AdminErros'
import AdminSaude from './pages/admin/AdminSaude'

const BOAS_VINDAS = '/bem-vindo'

// Protects all children — redirects to /login if not authenticated
const ProtectedRoute: React.FC = () => {
  const { user, isLoading, semConexao, tentarDeNovo } = useAuth()
  const { pathname, search } = useLocation()
  if (isLoading) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-background">
        <span role="status" aria-label="Abrindo o Rotina">
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-icone-xl animate-spin">progress_activity</span>
        </span>
      </div>
    )
  }
  if (semConexao) return <SemConexao onTentar={tentarDeNovo} />
  if (!user) return <Navigate to="/login" replace state={{ de: pathname + search }} />
  // Primeiro acesso: confirma o número e cadastra a primeira conta (dá para pular).
  // Quem chegou por um convite responde a ele antes.
  if (!user.onboarding_completed && pathname !== BOAS_VINDAS && !pathname.startsWith('/convite/')) {
    return <Navigate to={BOAS_VINDAS} replace />
  }
  return <Outlet />
}

// Quem já entrou (ou acabou de entrar) segue para onde ia: a tela que pediu o login ou o início.
const LoginGuard: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth()
  const { state } = useLocation()
  if (isLoading) return null
  if (isAuthenticated) return <Navigate to={state?.de ?? '/'} replace />
  return <Login />
}

const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/login" element={<LoginGuard />} />
            <Route element={<ProtectedRoute />}>
              <Route path={BOAS_VINDAS} element={<Onboarding />} />
              <Route path="/convite/:codigo" element={<Convite />} />
              <Route element={<Layout />}>
                <Route path="/" element={<Home />} />
                <Route path="/contas" element={<ContasShell />}>
                  <Route index element={<Navigate to="lista" replace />} />
                  <Route path="lista" element={<ContasLista />} />
                  {/* Gastos virou página própria; o endereço antigo continua chegando lá. */}
                  <Route path="gastos" element={<Navigate to="/gastos/dia-a-dia" replace />} />
                  <Route path="analise" element={<ContasAnalise />} />
                  <Route path="historico" element={<ContasHistorico />} />
                </Route>
                {/* Abas pela URL; o mesmo componente atende as duas para não perder o mês aberto. */}
                <Route path="/gastos" element={<Navigate to="/gastos/dia-a-dia" replace />} />
                <Route path="/gastos/importar" element={<ImportarExtrato />} />
                <Route path="/gastos/:aba" element={<Gastos />} />
                <Route path="/ativos" element={<AtivosShell />}>
                  <Route index element={<Navigate to="carteira" replace />} />
                  <Route path="carteira" element={<AtivosCarteira />} />
                  <Route path="renda-fixa" element={<RendaFixa />} />
                  <Route path="proventos" element={<Proventos />} />
                  <Route path="analise" element={<AtivosAnalise />} />
                  <Route path="imposto" element={<Imposto />} />
                </Route>
                <Route path="/contas/nova" element={<BillForm />} />
                <Route path="/contas/:id/editar" element={<BillForm />} />
                <Route path="/checklists" element={<ChecklistsShell />}>
                  <Route index element={<Navigate to="lista" replace />} />
                  <Route path="lista" element={<ChecklistsLista />} />
                  <Route path="analise" element={<ChecklistsAnalise />} />
                  <Route path="lembretes" element={<Lembretes />} />
                  <Route path="medidas" element={<Medidas />} />
                  <Route path="notas" element={<Notas />} />
                </Route>
                <Route path="/planejamento" element={<PlanejamentoShell />}>
                  <Route index element={<Navigate to="saldo" replace />} />
                  <Route path="saldo" element={<Saldo />} />
                  <Route path="economias" element={<Economias />} />
                  <Route path="assinaturas" element={<Assinaturas />} />
                </Route>
                {/* Os lembretes ficam nos Checklists; este endereço continua chegando lá. */}
                <Route path="/lembretes" element={<Navigate to="/checklists/lembretes" replace />} />
                <Route path="/diario" element={<Diario />} />
                <Route path="/admin" element={<AdminShell />}>
                  <Route index element={<Navigate to="geral" replace />} />
                  <Route path="geral" element={<AdminGeral />} />
                  <Route path="usuarios" element={<AdminUsuarios />} />
                  <Route path="usuarios/:id" element={<AdminUsuario />} />
                  <Route path="mensagens" element={<AdminMensagens />} />
                  <Route path="erros" element={<AdminErros />} />
                  <Route path="saude" element={<AdminSaude />} />
                </Route>
                <Route path="/notificacoes" element={<Notificacoes />} />
                <Route path="/configuracoes" element={<Configuracoes />} />
                <Route path="/como-usar" element={<ComoUsar />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
