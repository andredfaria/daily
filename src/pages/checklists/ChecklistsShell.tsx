import React from 'react'
import { Outlet } from 'react-router-dom'
import TabNav from '../../components/ui/TabNav'

const ChecklistsShell: React.FC = () => (
  <div className="space-y-6 md:space-y-8 animate-fadeIn">
    <TabNav
      tabs={[
        { to: 'lista', label: 'Checklists', icon: 'checklist' },
        { to: 'analise', label: 'Análise', icon: 'monitoring' },
        { to: 'lembretes', label: 'Lembretes', icon: 'alarm' },
        { to: 'medidas', label: 'Medidas', icon: 'straighten' },
        { to: 'notas', label: 'Notas', icon: 'edit_note' },
      ]}
    />
    <Outlet />
  </div>
)

export default ChecklistsShell
