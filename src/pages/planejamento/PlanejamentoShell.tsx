import React from 'react'
import { Outlet } from 'react-router-dom'
import TabNav from '../../components/ui/TabNav'

const PlanejamentoShell: React.FC = () => (
  <div className="space-y-6 md:space-y-8 animate-fadeIn">
    <TabNav
      tabs={[
        { to: 'saldo', label: 'Saldo', icon: 'account_balance' },
        { to: 'economias', label: 'Economias', icon: 'savings' },
        { to: 'assinaturas', label: 'Assinaturas', icon: 'subscriptions' },
      ]}
    />
    <Outlet />
  </div>
)

export default PlanejamentoShell
