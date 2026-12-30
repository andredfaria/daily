import React from 'react'
import { Outlet } from 'react-router-dom'
import TabNav from '../../components/ui/TabNav'

const ContasShell: React.FC = () => (
  <div className="space-y-6 md:space-y-8 animate-fadeIn">
    <TabNav
      tabs={[
        { to: 'lista', label: 'Contas', icon: 'receipt_long' },
        { to: 'analise', label: 'Análise', icon: 'monitoring' },
        { to: 'historico', label: 'Histórico', icon: 'history' },
      ]}
    />
    <Outlet />
  </div>
)

export default ContasShell
