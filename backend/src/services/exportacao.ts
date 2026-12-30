import type { PoolConnection } from 'mysql2/promise'
import pool from '../db'
import { arquivoCsv, linhaCsv, type CelulaCsv } from './csv'
import { relogioSP } from './datas'
import { carregarCategorias } from './expenseCategoryStore'
import { decryptPix } from './pixCrypto'
import { ROTULO_PROVENTO } from './relatorioIr'

/**
 * Cópia dos dados da pessoa: um JSON com tudo, para guardar, e um CSV por
 * assunto, para abrir na planilha.
 */

interface TabelaDoBackup {
  nome: string
  tabela: string
  /** Tabela sem user_id: chega pela tabela-mãe. */
  via?: { mae: string; coluna: string }
  /** Colunas de controle, sem serventia fora do Rotina. */
  fora?: string[]
}

/** Tabela nova de usuário entra aqui ou em FORA_DO_BACKUP: o teste de integração confere. */
export const TABELAS_DO_BACKUP: TabelaDoBackup[] = [
  { nome: 'categorias', tabela: 'expense_categories' },
  { nome: 'contas', tabela: 'bills', fora: ['household_id'] },
  { nome: 'contas_formas_de_pagamento', tabela: 'payment_methods', via: { mae: 'bills', coluna: 'bill_id' } },
  { nome: 'contas_vencimentos', tabela: 'bill_occurrences', via: { mae: 'bills', coluna: 'bill_id' }, fora: ['whatsapp_msg'] },
  { nome: 'contas_pagamentos', tabela: 'bill_payments' },
  { nome: 'gastos', tabela: 'expenses', fora: ['message_ref'] },
  { nome: 'gastos_metas', tabela: 'expense_goals' },
  { nome: 'gastos_limites', tabela: 'category_budgets' },
  { nome: 'receitas', tabela: 'incomes' },
  { nome: 'economias', tabela: 'savings_goals' },
  { nome: 'economias_depositos', tabela: 'savings_deposits' },
  { nome: 'assinaturas_ignoradas', tabela: 'subscription_ignores' },
  { nome: 'checklists', tabela: 'checklists' },
  { nome: 'checklists_metas', tabela: 'checklist_items', via: { mae: 'checklists', coluna: 'checklist_id' } },
  { nome: 'checklists_dias', tabela: 'checklist_daily_polls', fora: ['waha_poll_id', 'last_vote_timestamp'] },
  { nome: 'lembretes', tabela: 'reminders', fora: ['message_ref'] },
  { nome: 'diario', tabela: 'notes', fora: ['message_ref'] },
  { nome: 'medidas', tabela: 'metrics' },
  { nome: 'medidas_registros', tabela: 'metric_entries', fora: ['message_ref'] },
  { nome: 'ativos', tabela: 'assets' },
  { nome: 'ativos_operacoes', tabela: 'asset_operations' },
  { nome: 'ativos_proventos', tabela: 'asset_dividends' },
  { nome: 'ativos_historico', tabela: 'asset_snapshots' },
  { nome: 'renda_fixa', tabela: 'fixed_incomes' },
  { nome: 'alocacao_alvo', tabela: 'allocation_targets' },
]

/** Segredo, controle de envio ou, no grupo de contas compartilhadas, dado de outras pessoas. */
export const FORA_DO_BACKUP = [
  'sessions', 'atalho_tokens', 'activity_log', 'message_claims', 'message_retries', 'whatsapp_last_actions', 'calendar_feeds', 'notifications', 'household_members',
]

// O banco devolve DATE como instante, DECIMAL como texto e booleano como 0/1.
const converter = (campo: any, padrao: () => unknown): unknown => {
  if (campo.type === 'DATE') return campo.string()
  if (campo.type === 'NEWDECIMAL' || (campo.type === 'TINY' && campo.length === 1)) {
    const v = campo.string()
    if (v === null) return null
    return campo.type === 'TINY' ? v !== '0' : Number(v)
  }
  return padrao()
}

async function buscar(conn: Pick<PoolConnection, 'query'>, sql: string, valores: unknown[]): Promise<any[]> {
  const [linhas]: any = await conn.query({ sql, values: valores, typeCast: converter as any })
  return linhas
}

const sem = (linha: Record<string, unknown>, colunas: string[]): Record<string, unknown> =>
  Object.fromEntries(Object.entries(linha).filter(([c]) => !colunas.includes(c)))

export async function backupCompleto(userId: string, agora = new Date()): Promise<Record<string, unknown>> {
  const conn = await pool.getConnection()
  try {
    // Uma foto só do banco: nada muda entre uma tabela e a outra.
    await conn.query('START TRANSACTION WITH CONSISTENT SNAPSHOT')
    const [conta] = await buscar(conn, 'SELECT * FROM users WHERE id = ?', [userId])
    const dados: Record<string, unknown> = {}
    for (const { nome, tabela, via, fora = [] } of TABELAS_DO_BACKUP) {
      const linhas = via
        ? await buscar(conn, `SELECT t.* FROM ${tabela} t JOIN ${via.mae} m ON m.id = t.${via.coluna} WHERE m.user_id = ?`, [userId])
        : await buscar(conn, `SELECT * FROM ${tabela} WHERE user_id = ?`, [userId])
      dados[nome] = linhas.map((l) => {
        const limpa = sem(l, ['user_id', ...fora])
        // Quem pede o backup é a dona da chave: sai legível, como na tela.
        return 'pix_key' in limpa ? { ...limpa, pix_key: decryptPix(limpa.pix_key as string | null) } : limpa
      })
    }
    return { app: 'Rotina', versao: 1, gerado_em: agora.toISOString(), conta: sem(conta ?? {}, ['is_admin']), dados }
  } finally {
    await conn.query('ROLLBACK').catch(() => {})
    conn.release()
  }
}

// ─── CSV por assunto ───────────────────────────────────────────────────────

const br = (data: string | null): string | null => (data ? data.slice(0, 10).split('-').reverse().join('/') : null)
const diaDe = (instante: Date | null): string | null => (instante ? br(relogioSP(instante).data) : null)
const simNao = (v: unknown): string => (v ? 'Sim' : 'Não')

const ORIGEM: Record<string, string> = { app: 'App', whatsapp: 'WhatsApp', atalho: 'Atalho do iPhone', importacao: 'Extrato' }
const RECORRENCIA: Record<string, string> = {
  once: 'Uma vez', weekly: 'Semanal', biweekly: 'Quinzenal', monthly: 'Mensal',
  quarterly: 'Trimestral', semiannual: 'Semestral', annual: 'Anual',
}
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const ATIVO: Record<string, string> = { stock: 'Ação', fii: 'FII', crypto: 'Cripto' }
const OPERACAO: Record<string, string> = { compra: 'Compra', venda: 'Venda', posicao: 'Posição informada' }
const TITULO: Record<string, string> = {
  cdb: 'CDB ou RDB', lci_lca: 'LCI ou LCA', tesouro: 'Tesouro Direto', cri_cra: 'CRI ou CRA', debenture: 'Debênture', outro: 'Outro',
}
const INDEXADOR: Record<string, string> = { cdi: '% do CDI', selic: 'Selic +', ipca: 'IPCA +', pre: 'Prefixado' }

const vencimento = (r: any): string | null => {
  if (r.recurrence_type === 'once') return br(r.due_date)
  if (r.recurrence_type === 'weekly') return SEMANA[r.recurrence_day_of_week] ?? null
  return r.recurrence_day_of_month ? `dia ${r.recurrence_day_of_month}` : null
}

const repeticao = (r: any): string => {
  if (r.recurrence === 'once') return 'Uma vez'
  if (r.recurrence === 'daily') return 'Todo dia'
  if (r.recurrence === 'weekdays') return 'Segunda a sexta'
  if (r.recurrence === 'monthly') return `Todo dia ${r.day}`
  const dias: number[] = r.week_days ?? [r.day]
  return dias.map((d) => SEMANA[d]).join(', ')
}

interface Conjunto {
  colunas: string[]
  sql: string
  linha: (r: any, categoria: (chave: string) => string) => CelulaCsv[]
}

/** Os assuntos que saem em CSV. A lista do app fica em src/utils/exportacao.ts. */
export const CONJUNTOS: Record<string, Conjunto> = {
  gastos: {
    colunas: ['Data', 'Descrição', 'Categoria', 'Valor', 'Tipo', 'Origem', 'Observações', 'Link'],
    sql: 'SELECT * FROM expenses WHERE user_id = ? ORDER BY spent_on, created_at',
    linha: (r, cat) => [br(r.spent_on), r.description, cat(r.category), r.amount, r.kind === 'purchase' ? 'Compra' : 'Gasto', ORIGEM[r.source], r.notes, r.product_url],
  },
  contas: {
    colunas: ['Conta', 'Categoria', 'Valor', 'Valor fixo', 'Recorrência', 'Vencimento', 'Parcelas', 'Ativa', 'Observações'],
    sql: 'SELECT * FROM bills WHERE user_id = ? ORDER BY name',
    linha: (r, cat) => [r.name, cat(r.category), r.amount, simNao(r.is_fixed), RECORRENCIA[r.recurrence_type], vencimento(r), r.installments, simNao(r.is_active), r.description],
  },
  pagamentos: {
    colunas: ['Conta', 'Categoria', 'Vencimento', 'Valor', 'Pago em', 'Origem'],
    sql: 'SELECT * FROM bill_payments WHERE user_id = ? ORDER BY due_date, bill_name',
    linha: (r, cat) => [r.bill_name, cat(r.category), br(r.due_date), r.amount, diaDe(r.paid_at), ORIGEM[r.source]],
  },
  receitas: {
    colunas: ['Receita', 'Valor', 'Repete', 'Recebida em', 'Até'],
    sql: 'SELECT * FROM incomes WHERE user_id = ? ORDER BY received_on, name',
    linha: (r) => [r.name, r.amount, r.kind === 'monthly' ? 'Todo mês' : 'Uma vez', br(r.received_on), br(r.ended_on)],
  },
  economias: {
    colunas: ['Meta', 'Data', 'Valor', 'Observação'],
    sql: `SELECT d.*, g.name FROM savings_deposits d JOIN savings_goals g ON g.id = d.goal_id
           WHERE d.user_id = ? ORDER BY g.name, d.deposited_on`,
    linha: (r) => [r.name, br(r.deposited_on), r.amount, r.note],
  },
  operacoes: {
    colunas: ['Ativo', 'Tipo', 'Operação', 'Data', 'Quantidade', 'Preço', 'Custos'],
    sql: 'SELECT * FROM asset_operations WHERE user_id = ? ORDER BY traded_on, seq',
    linha: (r) => [r.ticker, ATIVO[r.asset_kind], OPERACAO[r.kind], br(r.traded_on), r.quantity, r.price, r.costs],
  },
  proventos: {
    colunas: ['Ativo', 'Tipo', 'Provento', 'Pago em', 'Valor'],
    sql: 'SELECT * FROM asset_dividends WHERE user_id = ? ORDER BY paid_on, ticker',
    linha: (r) => [r.ticker, ATIVO[r.asset_kind], ROTULO_PROVENTO[r.kind as keyof typeof ROTULO_PROVENTO], br(r.paid_on), r.amount],
  },
  'renda-fixa': {
    colunas: ['Título', 'Tipo', 'Indexador', 'Taxa', 'Aplicado', 'Desde', 'Vencimento', 'Resgatado em', 'Valor do resgate'],
    sql: 'SELECT * FROM fixed_incomes WHERE user_id = ? ORDER BY started_on, name',
    linha: (r) => [r.name, TITULO[r.kind], INDEXADOR[r.indexer], r.rate, r.principal, br(r.started_on), br(r.matures_on), br(r.closed_on), r.closed_amount],
  },
  checklists: {
    colunas: ['Data', 'Checklist', 'Metas feitas', 'Metas do dia', 'Quais'],
    sql: `SELECT p.*, c.name FROM checklist_daily_polls p JOIN checklists c ON c.id = p.checklist_id
           WHERE p.user_id = ? ORDER BY p.poll_date, c.name`,
    linha: (r) => [br(r.poll_date), r.name, r.completed_count, r.total_count, (r.selected_options ?? []).join(', ') || null],
  },
  lembretes: {
    colunas: ['Lembrete', 'Data', 'Hora', 'Repete', 'Ativo'],
    sql: "SELECT * FROM reminders WHERE user_id = ? AND status <> 'canceled' ORDER BY next_at",
    linha: (r) => [r.text, diaDe(r.next_at), r.time_of_day, repeticao(r), simNao(r.status === 'active')],
  },
  diario: {
    colunas: ['Data', 'Nota'],
    sql: 'SELECT * FROM notes WHERE user_id = ? ORDER BY entry_date, created_at',
    linha: (r) => [br(r.entry_date), r.text],
  },
}

export async function csvDoConjunto(userId: string, chave: string): Promise<string | null> {
  if (!Object.hasOwn(CONJUNTOS, chave)) return null
  const conjunto = CONJUNTOS[chave]
  const [linhas, categorias] = await Promise.all([buscar(pool as any, conjunto.sql, [userId]), carregarCategorias(userId)])
  const nomes = new Map(categorias.map((c) => [c.key, c.nome]))
  const categoria = (k: string): string => nomes.get(k) ?? k
  return arquivoCsv([linhaCsv(...conjunto.colunas), ...linhas.map((l) => linhaCsv(...conjunto.linha(l, categoria).map((v) => v ?? null)))])
}
