import React from 'react'
import { Outlet } from 'react-router-dom'
import TabNav from '../../components/ui/TabNav'

const AtivosShell: React.FC = () => (
  <div className="space-y-6 md:space-y-8 animate-fadeIn">
    <TabNav
      tabs={[
        { to: 'carteira', label: 'Carteira', icon: 'account_balance_wallet' },
        { to: 'renda-fixa', label: 'Renda fixa', icon: 'account_balance' },
        { to: 'proventos', label: 'Proventos', icon: 'payments' },
        { to: 'analise', label: 'Análise', icon: 'monitoring' },
        { to: 'imposto', label: 'Imposto', icon: 'request_quote' },
      ]}
    />
    <Outlet />
  </div>
)

export default AtivosShell
