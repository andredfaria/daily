export type RecurrenceType = 'monthly' | 'weekly' | 'once' | 'biweekly' | 'quarterly' | 'semiannual' | 'annual'
/** Chave de categoria — a mesma lista dos gastos (padrão ou id da criada pelo usuário). */
export type BillCategory = string
export type NotificationStatus = 'scheduled' | 'sent' | 'failed' | 'skipped'
export type PaymentMethodType = 'pix' | 'boleto'
export type PixKeyType = 'cpf' | 'email' | 'phone' | 'random'

export interface PaymentMethod {
  id: string
  bill_id: string
  type: PaymentMethodType
  pix_key_type?: PixKeyType
  pix_key?: string
  pix_beneficiary?: string
  boleto_code?: string
  is_primary: boolean
  created_at: string
}

export interface Bill {
  id: string
  user_id: string
  name: string
  category?: BillCategory
  description?: string
  amount: number
  /** Fixa: valor igual todo mês. Variável: amount é estimativa e o valor real vai na ocorrência. */
  is_fixed: boolean
  recurrence_type: RecurrenceType
  recurrence_day_of_month?: number
  recurrence_day_of_week?: number
  due_date?: string
  days_before_alert: number
  is_active: boolean
  /** Conta parcelada: repete esse número de vezes e se desativa. null = sem fim. */
  installments?: number | null
  /** Só conta parcelada: quantas parcelas já foram pagas. */
  installments_paid?: number
  created_at: string
  updated_at: string
  payment_methods?: PaymentMethod[]
  /** Só conta variável: vencimento do mês corrente (ou o próximo), onde vai o valor real. */
  ocorrencia_atual?: OcorrenciaAtual | null
}

export interface OcorrenciaAtual {
  id: string
  bill_id: string
  due_date: string
  amount: number
  amount_is_actual: boolean | number
  /** Quando foi marcada como paga; null = em aberto. */
  paid_at: string | null
  paid_source: 'app' | 'whatsapp' | null
}

/** Valor real bem fora da média dos últimos pagamentos da conta variável. */
export interface VariacaoDaConta {
  pct: number
  media: number
  pagamentos: number
}

export interface BillOccurrence {
  id: string
  bill_id: string
  bill?: Bill
  bill_name?: string
  due_date: string
  amount: number
  amount_is_actual?: boolean | number
  paid_at?: string | null
  whatsapp_msg?: string
  created_at: string
  updated_at: string
}

export interface Notification {
  id: string
  bill_occurrence_id: string
  type: 'before_due' | 'on_due_date'
  scheduled_for: string
  sent_at?: string
  status: NotificationStatus
  waha_message_id?: string
  message_body?: string
  error_detail?: string
  created_at: string
}

export interface NotificationEnriched extends Notification {
  bill_name: string
  due_date: string
  amount: number
  pm_type?: 'pix' | 'boleto'
  pix_key_type?: PixKeyType
  pix_key?: string
  pix_beneficiary?: string
  boleto_code?: string
}

export interface ChecklistPollNotif {
  id: string
  checklist_id: string
  checklist_name: string
  poll_date: string
  status: 'pending' | 'sent' | 'completed'
  completed_count: number
  total_count: number
  completion_pct: number
  selected_options: string[]
  items: string[]
  sent_at?: string
}

export interface User {
  id: string
  name?: string
  whatsapp_number: string
  timezone: string
  is_active: boolean
  is_admin?: boolean
  whatsapp_alerts_enabled: boolean
  weekly_summary_enabled: boolean
  default_days_before_alert: number
  notification_time: number
  summary_enabled: boolean
  summary_day_of_week: number
  monthly_summary_enabled: boolean
  monthly_expense_budget_limit: number | null
  /** Meta por fim de semana (quinta a domingo). */
  weekend_expense_goal?: number | null
  /** Dias do bloco da meta semanal, 0=domingo (padrão quinta a domingo). */
  weekend_goal_start_dow?: number
  weekend_goal_end_dow?: number
  onboarding_completed: boolean
  created_at: string
  updated_at: string
}

export interface ChecklistItem {
  id: string
  checklist_id: string
  text: string
  sort_order: number
  // inherit = segue os dias do checklist (padrão); os demais valem por si
  recurrence_type?: ChecklistItemRecurrenceType
  recurrence_days: number[] | null
}

export type ChecklistRecurrenceType = 'daily' | 'weekdays' | 'custom'
export type ChecklistItemRecurrenceType = 'inherit' | 'daily' | 'weekdays' | 'custom'

export interface Checklist {
  id: string
  user_id: string
  name: string
  send_time: number
  /** Hora do lembrete do que falta marcar; null = desligado. */
  reminder_hour: number | null
  recurrence_type: ChecklistRecurrenceType
  recurrence_days: number[] | null
  timezone: string
  is_active: boolean
  // Pausado pela regra de 3 dias sem resposta (não por escolha do usuário)
  paused_by_inactivity?: boolean
  items: ChecklistItem[]
  created_at: string
  updated_at: string
}

export interface DailyPoll {
  id: string
  poll_date: string
  waha_poll_id?: string
  selected_options: string[]
  // Metas que foram enviadas nesta enquete. Ausente/undefined em enquetes
  // antigas, quando todas as metas do checklist entravam.
  items?: string[]
  completed_count: number
  total_count: number
  completion_pct: number
  status: 'pending' | 'sent' | 'completed'
  created_at: string
}

export interface ChecklistStatsEntry {
  checklist_id: string
  week_count: number
  month_count: number
  total_count: number
  // Dias da janela em que a configuração atual prevê enquete (>= 2 metas ativas)
  week_expected: number
  month_expected: number
}

export interface ChecklistHistoryDay {
  poll_date: string
  completion_pct: number
  // Texto dos itens marcados no dia — é o que pinta o heatmap de cada item
  selected_options: string[]
  // Itens enviados na enquete daquele dia. null = enquete antiga (todos).
  items?: string[] | null
}

export interface ChecklistItemStat {
  text: string
  marked_count: number
  total_polls: number
  pct: number
  streak_current: number
  streak_best: number
}

// Contrato compartilhado com o backend (backend/src/services/checklistConsistency.ts)
// — qualquer mudança de forma aqui quebra a integração.
export interface JanelaConstancia {
  dias_com_poll: number      // denominador: polls enviados na janela
  dias_respondidos: number   // completed_count > 0
  dias_completos: number     // completion_pct >= 100
}

export interface ComparativoConstancia {
  atual: JanelaConstancia
  anterior: JanelaConstancia
}

export interface ConstanciaChecklist {
  semana: ComparativoConstancia
  mes: ComparativoConstancia
  sequencia: { atual: number; melhor: number }
}

export interface ChecklistTodayInfo {
  count: number
  canSend: boolean
  reason: 'ok' | 'texto' | 'nenhum_item'
  // Texto das metas ativas hoje (ou das que foram enviadas, se já houve enquete)
  items: string[]
}

export interface ChecklistDashboardData {
  checklist: Checklist | null
  today: DailyPoll | null
  todayInfo: ChecklistTodayInfo | null
  history: Array<{
    poll_date: string
    completed_count: number
    total_count: number
    completion_pct: number
    status: string
  }>
  itemStats: ChecklistItemStat[]
  constancia: ConstanciaChecklist
}

export interface DashboardStats {
  active_bills: number
  due_this_week: number
  waha_connected: boolean
}

export interface CategoryBreakdown {
  category: string
  total: number
  count: number
  pct: number
}

export interface ByCategoryResponse {
  from: string
  to: string
  total: number
  categorias: CategoryBreakdown[]
}

export interface ProjectionMonth {
  ano: number
  mes: number
  label: string
  total: number
}

export interface ProjectionResponse {
  meses: ProjectionMonth[]
}

export interface BudgetResponse {
  total: number
  /** Limite mensal dos gastos avulsos. Contas não têm limite. */
  orcamentoGastos: number | null
  qtdContas: number
  porCategoria: Array<{ category: string; total: number }>
  /** Gastos avulsos do mês — fora de total, que é só de contas. */
  gastosAvulsos: number
  qtdGastos: number
}

/** Fechamento das contas de um mês (GET /api/analytics/bills-month). */
export type SituacaoContaMes = 'paga' | 'atrasada' | 'a_vencer'

export interface ItemFechamentoContas {
  id: string
  bill_name: string
  due_date: string
  amount: number
  situacao: SituacaoContaMes
  paid_at: string | null
  /** Onde foi marcada como paga; null enquanto em aberto. */
  source: 'app' | 'whatsapp' | null
  /** Conta variável sem valor real informado: o valor é a estimativa. */
  estimado: boolean
}

export interface CategoriaFechamentoContas {
  category: string
  pago: number
  aberto: number
  total: number
  itens: ItemFechamentoContas[]
}

export interface FechamentoContasResponse {
  mes: string // YYYY-MM
  pago: number
  aberto: number
  atrasado: number
  qtdPagas: number
  qtdAbertas: number
  qtdAtrasadas: number
  categorias: CategoriaFechamentoContas[]
}

/** Pago x em aberto de um mês (GET /api/analytics/bills-history). */
export interface MesHistoricoContas {
  mes: string // YYYY-MM
  pago: number
  aberto: number
  qtdPagas: number
  qtdAbertas: number
}

export interface Expense {
  id: string
  amount: number
  description: string
  /** Chave da categoria (ver utils/categoriasGasto.ts). */
  category: string
  spent_on: string
  source: 'whatsapp' | 'app' | 'atalho'
  /** 'purchase' = compra da aba Compras (mesmo gasto, com link e observações). */
  kind: 'expense' | 'purchase'
  product_url: string | null
  notes: string | null
  created_at: string
}

export interface ExpensesResponse {
  /** null quando a busca foi por intervalo (from/to). */
  month: string | null
  from: string
  to: string
  total: number
  gastos: Expense[]
  /** Soma só das compras (kind = 'purchase') do mês. */
  totalCompras: number
}

export interface OcorrenciaTop {
  id: string
  bill_id: string
  bill_name: string
  category: string
  amount: number
  due_date: string
}

export interface TopOccurrencesResponse {
  ocorrencias: OcorrenciaTop[]
}

export type AssetKind = 'stock' | 'fii' | 'crypto'

export interface Asset {
  id: string
  user_id: string
  ticker: string
  kind: AssetKind
  quantity: number
  avg_price: number
  target_price: number | null
  stop_price: number | null
  target_triggered_at: string | null
  stop_triggered_at: string | null
  last_price: number | null
  last_quote_at: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface AssetWithQuote extends Asset {
  short_name: string
  current_price: number | null
  quote_stale: boolean
  invested_value: number
  current_value: number | null
  profit_loss: number | null
  profit_loss_pct: number | null
}

export interface AssetHistoryPoint {
  date: string
  current_value: number
  invested_value: number
}

export interface AssetHistoryResponse {
  pontos: AssetHistoryPoint[]
}

// Rentabilidade acumulada em %, todas a partir do primeiro dia da janela.
// CDI e IBOV vêm null quando a fonte não respondeu.
export interface AssetBenchmarkPoint {
  date: string
  carteira: number
  cdi: number | null
  ibov: number | null
}

export interface AssetBenchmarkResponse {
  pontos: AssetBenchmarkPoint[]
  cdi_disponivel: boolean
  ibov_disponivel: boolean
}

// ── Painel admin (espelha backend/src/routes/admin.ts) ──
export type StatusAtividade = 'ok' | 'falha' | 'ignorado'

export interface LinhaAtividade {
  id: number
  user_id: string | null
  user_name: string | null
  user_whatsapp: string | null
  kind: string
  status: StatusAtividade
  ref: string | null
  detail: string | null
  error: string | null
  meta: Record<string, unknown> | null
  created_at: string
}

export interface UsuarioAdmin {
  id: string
  name: string | null
  whatsapp_number: string
  created_at: string
  is_admin: number | boolean
  ultimo_acesso: string | null
  sessoes_ativas: number
  logins_30d: number
  comandos_30d: number
  mensagens_30d: number
  falhas_30d: number
  contas_ativas: number
  gastos_mes: number
  ativos: number
  checklists: number
  /** Sem nenhum dado e parado há 7 dias: candidato à limpeza em lote. */
  vazio: number | boolean
}

export interface SessaoAdmin {
  id: string
  user_agent: string | null
  created_at: string
  last_used_at: string
}

export interface UsuarioAdminDetalhe extends UsuarioAdmin {
  sessoes: SessaoAdmin[]
  whatsapp_alerts_enabled: number | boolean
  notification_time: number
  summary_enabled: number | boolean
}

export interface VisaoGeralAdmin {
  falhasPorTipo: { kind: string; ref: string | null; total: number }[]
  ativos: { h24: number; d7: number; d30: number }
  enviadasHoje: number
  ultimasFalhas: LinhaAtividade[]
}

export interface FiltrosAtividade {
  user_id?: string
  kind?: string
  status?: StatusAtividade
  antes_de?: string
  limite?: number
}

export interface PaginaAtividade {
  itens: LinhaAtividade[]
  proximo: string | number | null
}
