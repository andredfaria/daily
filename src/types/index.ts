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
  /** Aparece para o grupo de quem cadastrou. */
  shared: boolean
  /** Primeiro nome de quem cadastrou, quando é de outra pessoa do grupo; null = minha. */
  owner_name: string | null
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
  /** Quem pagou, quando foi outra pessoa do grupo. */
  paid_by_name?: string | null
  /** Só na resposta de pagar/informar valor, quando fugiu da média dos últimos pagamentos. */
  variacao?: VariacaoDaConta | null
}

export interface SituacaoAssistente {
  /** Falso quando o servidor não tem a chave da API. */
  disponivel: boolean
  ligado: boolean
  /** Mensagens lidas hoje, de `limite`. */
  usadas: number
  limite: number
}

/** Pessoas que dividem contas, de quem entrou primeiro ao último. */
export interface Grupo {
  pessoas: Array<{ id: string; nome: string; eu: boolean }>
  /** Validade do convite em aberto. */
  convite_ate: string | null
  posso_tirar: boolean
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
  /** Falha com reenvio automático marcado; null = não será refeita sozinha. */
  next_attempt_at?: string | null
  created_at: string
}

/** Sessão do WhatsApp: estado atual e desde quando está assim. */
export interface StatusWhatsapp {
  connected: boolean
  status?: string
  since?: string | null
  checked_at?: string | null
  /** Mensagens deste usuário esperando a próxima tentativa. */
  pending_retries?: number
}

export interface NotificationEnriched extends Notification {
  bill_name: string
  due_date: string
  amount: number
  /** O que será enviado; null depois do envio (o texto fica em `message_body`). */
  preview: string | null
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
  default_days_before_alert: number
  notification_time: number
  summary_enabled: boolean
  summary_day_of_week: number
  monthly_summary_enabled: boolean
  monthly_expense_budget_limit: number | null
  /** Avisar quando a conta variar mais que isto (%); null = desligado. */
  bill_variation_alert_pct?: number | null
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
  /** Horário próprio de envio (0 a 23); null = o do checklist. */
  send_hour?: number | null
  /** Vezes por semana que a pessoa quer cumprir. */
  weekly_goal?: number | null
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
  weekly_goal: number | null
  /** Dias marcados nesta semana (domingo a sábado). */
  week_done: number
  /** Semanas seguidas com a meta batida. */
  weeks_streak: number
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
  /** O que ainda vai sair hoje, por horário de envio. */
  later: GrupoDoDia[]
}

export interface GrupoDoDia {
  hora: number
  itens: string[]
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
  variacao?: VariacaoDaConta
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
  source: 'whatsapp' | 'app' | 'atalho' | 'importacao'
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
  /** Total recebido em proventos. */
  dividends: number
  /** Lucro ou prejuízo das vendas já feitas. */
  realized: number
  /** Valorização da posição, vendas e proventos somados; null sem cotação. */
  total_return: number | null
  /** Tudo o que já foi colocado no ativo, inclusive o que já foi vendido. */
  applied: number
  /** `total_return` sobre `applied`. */
  total_return_pct: number | null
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

// ── Investimentos (espelha backend/src/routes/investimentos.ts) ──
/** `posicao` é a quantidade informada no cadastro ou corrigida à mão. */
export type TipoOperacao = 'compra' | 'venda' | 'posicao'

export interface OperacaoAtivo {
  id: string
  tipo: TipoOperacao
  data: string
  quantidade: number
  preco: number
  custos: number
  /** Só nas vendas. */
  resultado: number | null
  day_trade: boolean
}

export interface OperacoesAtivoResponse {
  posicao: { quantidade: number; preco_medio: number }
  operacoes: OperacaoAtivo[]
}

export type TipoProvento = 'dividendo' | 'jcp' | 'rendimento'

export interface Provento {
  id: string
  /** null quando o ativo já saiu da carteira. */
  ativo: string | null
  ticker: string
  ativo_tipo: AssetKind
  tipo: TipoProvento
  data: string
  valor: number
}

export interface ProventosResponse {
  ano: number
  anos: number[]
  total: number
  ultimos_12_meses: number
  por_mes: Array<{ mes: string; total: number }>
  itens: Provento[]
}

export type Indexador = 'cdi' | 'selic' | 'ipca' | 'pre'
export type TipoTitulo = 'cdb' | 'lci_lca' | 'tesouro' | 'cri_cra' | 'debenture' | 'outro'

export interface TituloRendaFixa {
  id: string
  nome: string
  tipo: TipoTitulo
  indexador: Indexador
  /** Percentual do CDI ou taxa ao ano, conforme o indexador. */
  taxa: number
  /** Valor aplicado. */
  valor: number
  inicio: string
  vencimento: string | null
  isento: boolean
  encerrado_em: string | null
  dias: number
  vencido: boolean
  /** Valores de hoje (ou do resgate); null quando o índice não estava disponível. */
  hoje: { bruto: number; rendimento: number; aliquota: number; iof: number; ir: number; liquido: number } | null
}

export interface RendaFixaResponse {
  titulos: TituloRendaFixa[]
  total: { aplicado: number; bruto: number; liquido: number }
  sem_indice: number
}

export type ClasseAtivo = AssetKind | 'renda_fixa'
/** Percentual desejado em cada classe; tudo zero = sem meta. */
export type AlocacaoAlvo = Record<ClasseAtivo, number>

export type GrupoIr = 'acoes' | 'day_trade' | 'fii' | 'cripto'

export interface RelatorioIr {
  ano: number
  /** 31/12 ou hoje, no ano corrente. */
  ate: string
  anos: number[]
  bens: Array<{ ticker: string; kind: AssetKind; quantidadeAnterior: number; custoAnterior: number; quantidade: number; custo: number }>
  proventos: Array<{ ticker: string; tipo: TipoProvento; total: number }>
  meses: Array<{
    mes: string
    grupo: GrupoIr
    vendido: number
    resultado: number
    isento: boolean
    compensado: number
    base: number
    imposto: number
    prejuizoAcumulado: number
  }>
  rendaFixa: Array<{
    nome: string
    aplicado: number
    saldoAnterior: number | null
    saldo: number | null
    resgatado: number
    rendimento: number
    imposto: number
  }>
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

export interface SaudeAdmin {
  sessao: { connected: boolean; status: string; since: string | null; checked_at: string | null } | null
  cotas: { provedor: string; requisicoes: number; limite: number | null; pct: number | null }[]
  envios: { tipo: string | null; ok: number; falha: number; ignorado: number; ultima_falha: string | null }[]
  reenvios: { id: string | number; kind: string; attempts: number; next_attempt_at: string; last_error: string | null; user_name: string | null }[]
  indefinidos: { id: string; kind: string; undefined_at: string; last_error: string | null; user_name: string | null }[]
  ticks: { tick_key: string; ran_at: string; duration_ms: number | null }[]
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

// ─── Planejamento ──────────────────────────────────────────────────────────

export interface OrcamentoCategoria {
  category: string
  limite: number
  gasto: number
  pct: number
  /** Negativo quando estourou. */
  restante: number
}

export type TipoReceita = 'once' | 'monthly'

export interface Receita {
  id: string
  name: string
  amount: number
  kind: TipoReceita
  received_on: string
  ended_on: string | null
  /** Dia em que cai no mês pedido. */
  data: string
}

export interface SaldoDoMes {
  mes: string
  receitas: { total: number; recebido: number; itens: Receita[] }
  contas: { total: number; pago: number; aberto: number }
  gastos: number
  /** Depósitos menos retiradas nas metas de economia; não entra no saldo. */
  guardado: number
  saldo: number
  historico: Array<{ mes: string; receitas: number; saidas: number; saldo: number }>
}

export interface DepositoEconomia {
  id: string
  /** Negativo = retirada. */
  amount: number
  deposited_on: string
  note: string | null
}

export interface MetaEconomia {
  id: string
  name: string
  icon: string
  target_amount: number
  target_date: string | null
  guardado: number
  depositos: DepositoEconomia[]
  pct: number
  falta: number
  concluida: boolean
  atrasada: boolean
  mesesRestantes: number | null
  porMes: number | null
}

export interface Assinatura {
  chave: string
  nome: string
  valor: number
  periodicidade: 'semanal' | 'quinzenal' | 'mensal' | 'trimestral' | 'semestral' | 'anual'
  totalAnual: number
  ultima: string | null
  origem: 'gasto' | 'conta'
  valorAnterior: number | null
}

export interface AssinaturasResponse {
  itens: Assinatura[]
  ignoradas: Assinatura[]
  totalMensal: number
  totalAnual: number
}

// ─── Importação de extrato ─────────────────────────────────────────────────

export interface LinhaExtrato {
  /** Identidade do lançamento: importar o mesmo arquivo de novo não duplica. */
  ref: string
  tipo: 'gasto' | 'receita'
  data: string
  descricao: string
  valor: number
  /** null nas entradas. */
  categoria: string | null
  marcada: boolean
  /** Por que não veio marcada. */
  aviso: string | null
}

export interface PreviaExtrato {
  formato: 'ofx' | 'csv'
  cartao: boolean
  /** null = o arquivo não deixa dúvida sobre o sinal. */
  positivoEhGasto: boolean | null
  ignoradas: number
  jaImportadas: number
  de: string
  ate: string
  linhas: LinhaExtrato[]
}

export interface ImportacaoRecente {
  lote: string
  quando: string
  gastos: number
  receitas: number
  total: number
  de: string
  ate: string
}

export type RepeticaoLembrete =
  | { tipo: 'once' }
  | { tipo: 'weekly'; dias: number[] }
  | { tipo: 'monthly'; dia: number }

/** Lembrete livre ("ligar pro dentista"), enviado pelo WhatsApp na hora marcada. */
export interface LembreteLivre {
  id: string
  texto: string
  /** Próximo envio: dia e hora em São Paulo. */
  data: string
  hora: string
  repeticao: RepeticaoLembrete
  /** "todo dia", "toda terça e quinta"; vazio quando não repete. */
  rotulo: string
  ativo: boolean
  /** Não pôde ser entregue no WhatsApp. */
  falhou: boolean
  enviadoEm: string | null
}

export interface ListaLembretes {
  proximos: LembreteLivre[]
  enviados: LembreteLivre[]
}

export interface NotaDiario {
  id: string
  texto: string
  em: string
  origem: 'app' | 'whatsapp'
}

export interface DiaDoDiario {
  data: string
  notas: NotaDiario[]
  checklists: Array<{ nome: string; feitos: string[]; total: number }>
  gastos: { total: number; itens: Array<{ descricao: string; valor: number }> } | null
  contas: Array<{ nome: string; valor: number }>
}

export interface LinhaDoTempo {
  dias: DiaDoDiario[]
  /** De onde continuar; null quando não há nada mais antigo. */
  proximo: string | null
}
