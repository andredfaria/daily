/** Assuntos que saem em CSV. As chaves são as de CONJUNTOS em backend/src/services/exportacao.ts. */
export const PLANILHAS: Array<{ value: string; label: string; icon: string }> = [
  { value: 'gastos', label: 'Gastos', icon: 'payments' },
  { value: 'contas', label: 'Contas', icon: 'receipt_long' },
  { value: 'pagamentos', label: 'Pagamentos de contas', icon: 'task_alt' },
  { value: 'receitas', label: 'Receitas', icon: 'account_balance_wallet' },
  { value: 'economias', label: 'Economias', icon: 'savings' },
  { value: 'operacoes', label: 'Compras e vendas de ativos', icon: 'swap_horiz' },
  { value: 'proventos', label: 'Proventos', icon: 'paid' },
  { value: 'renda-fixa', label: 'Renda fixa', icon: 'account_balance' },
  { value: 'checklists', label: 'Checklists por dia', icon: 'checklist' },
  { value: 'lembretes', label: 'Lembretes', icon: 'alarm' },
  { value: 'diario', label: 'Diário', icon: 'auto_stories' },
]
