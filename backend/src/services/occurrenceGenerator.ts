import { v4 as uuidv4 } from 'uuid'
import pool from '../db'
import { limitarParcelas, parcelamentoEncerrado } from './contaParcelada'
import { hojeSP } from './datas'
import { mesDaData, permiteVariasNoMes } from './recorrenciaContas'
import type { TipoRecorrencia } from './recorrenciaContas'

function lastDayOfMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate()
}

function toDateString(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function generateMonthlyDates(dayOfMonth: number, count = 12): string[] {
  const dates: string[] = []
  const now = hojeSP()
  for (let i = 0; i < count; i++) {
    const year = now.getFullYear() + Math.floor((now.getMonth() + i) / 12)
    const month = (now.getMonth() + i) % 12
    const cappedDay = Math.min(dayOfMonth, lastDayOfMonth(year, month))
    dates.push(`${year}-${String(month + 1).padStart(2, '0')}-${String(cappedDay).padStart(2, '0')}`)
  }
  return dates
}

function generateWeeklyDates(dayOfWeek: number, count = 12): string[] {
  const dates: string[] = []
  const now = hojeSP()
  const daysUntilTarget = (dayOfWeek - now.getDay() + 7) % 7 || 7
  const first = new Date(now)
  first.setDate(now.getDate() + daysUntilTarget)
  for (let i = 0; i < count; i++) {
    const d = new Date(first)
    d.setDate(first.getDate() + i * 7)
    dates.push(toDateString(d))
  }
  return dates
}

function generateBiweeklyDates(dayOfWeek: number, count = 12): string[] {
  const dates: string[] = []
  const now = hojeSP()
  const daysUntilTarget = (dayOfWeek - now.getDay() + 7) % 7 || 14
  const first = new Date(now)
  first.setDate(now.getDate() + daysUntilTarget)
  for (let i = 0; i < count; i++) {
    const d = new Date(first)
    d.setDate(first.getDate() + i * 14)
    dates.push(toDateString(d))
  }
  return dates
}

function generateNMonthlyDates(dayOfMonth: number, monthStep: number, count = 6): string[] {
  const dates: string[] = []
  const now = hojeSP()
  for (let i = 0; i < count; i++) {
    const totalMonths = now.getMonth() + i * monthStep
    const year = now.getFullYear() + Math.floor(totalMonths / 12)
    const month = totalMonths % 12
    const cappedDay = Math.min(dayOfMonth, lastDayOfMonth(year, month))
    dates.push(`${year}-${String(month + 1).padStart(2, '0')}-${String(cappedDay).padStart(2, '0')}`)
  }
  return dates
}

interface ContaParaGerar {
  recurrence_type: TipoRecorrencia
  recurrence_day_of_month?: number | null
  recurrence_day_of_week?: number | null
  /** 'YYYY-MM-DD', ou o Date que o mysql2 devolve num SELECT * da conta. */
  due_date?: string | Date | null
  amount: number
  /** Conta parcelada: total de vencimentos. null/undefined = sem fim. */
  installments?: number | null
}

// Datas que o gerador produz hoje, partindo do mês/semana corrente.
function datasDoGerador(bill: ContaParaGerar): string[] {
  if (bill.recurrence_type === 'once') {
    if (!bill.due_date) return []
    // String(Date) vira "Sat Dec 26 2026...": o INSERT recusava e o vencimento
    // só nascia no tick da meia-noite, sem lembrete no próprio dia.
    return [bill.due_date instanceof Date ? toDateString(bill.due_date) : bill.due_date.slice(0, 10)]
  }
  if (bill.recurrence_type === 'weekly' || bill.recurrence_type === 'biweekly') {
    if (bill.recurrence_day_of_week == null) return []
    return bill.recurrence_type === 'weekly'
      ? generateWeeklyDates(bill.recurrence_day_of_week)
      : generateBiweeklyDates(bill.recurrence_day_of_week)
  }
  if (!bill.recurrence_day_of_month) return []
  if (bill.recurrence_type === 'monthly') return generateMonthlyDates(bill.recurrence_day_of_month)
  if (bill.recurrence_type === 'quarterly') return generateNMonthlyDates(bill.recurrence_day_of_month, 3)
  if (bill.recurrence_type === 'semiannual') return generateNMonthlyDates(bill.recurrence_day_of_month, 6)
  return generateNMonthlyDates(bill.recurrence_day_of_month, 12, 3)
}

/**
 * Datas alvo que ainda devem virar ocorrências. Fora semanal/quinzenal, uma
 * data cujo mês já tem ocorrência (existente ou já escolhida nesta rodada) é
 * descartada: a conta tem no máximo uma ocorrência por mês.
 */
export function datasNovasPermitidas(
  targetDates: string[], dueDatesExistentes: string[], variasNoMes: boolean,
): string[] {
  const existentes = new Set(dueDatesExistentes)
  const mesesOcupados = new Set(variasNoMes ? [] : dueDatesExistentes.map(mesDaData))
  const resultado: string[] = []
  for (const d of targetDates) {
    if (existentes.has(d)) continue
    if (!variasNoMes) {
      const m = mesDaData(d)
      if (mesesOcupados.has(m)) continue
      mesesOcupados.add(m)
    }
    existentes.add(d)
    resultado.push(d)
  }
  return resultado
}

// Insere as datas que a conta ainda não tem. Devolve quantas entraram.
// Conta parcelada não passa do total: as que ela já tem contam como parcelas.
async function inserirDatasQueFaltam(
  billId: string, targetDates: string[], amount: number,
  installments: number | null | undefined, variasNoMes: boolean,
): Promise<number> {
  if (!targetDates.length) return 0

  const [existing]: any = await pool.query(
    `SELECT DATE_FORMAT(due_date, '%Y-%m-%d') AS due_date FROM bill_occurrences WHERE bill_id = ?`,
    [billId]
  )
  const existingDates: string[] = existing.map((r: any) => {
    const d = r.due_date instanceof Date ? toDateString(r.due_date) : String(r.due_date).slice(0, 10)
    return d
  })

  const novas = datasNovasPermitidas(targetDates, existingDates, variasNoMes)
  const toInsert = limitarParcelas(
    novas,
    installments, existingDates.length, toDateString(hojeSP()),
  )
  if (!toInsert.length) return 0

  const values = toInsert.map(d => [uuidv4(), billId, d, amount, new Date(), new Date()])
  await pool.query(
    `INSERT INTO bill_occurrences (id, bill_id, due_date, amount, created_at, updated_at) VALUES ?`,
    [values]
  )
  console.log(`[occurrences] geradas ${toInsert.length} ocorrência(s) para bill ${billId}`)
  return toInsert.length
}

export async function generateOccurrencesForBill(billId: string, bill: ContaParaGerar): Promise<void> {
  await inserirDatasQueFaltam(
    billId, datasDoGerador(bill), bill.amount, bill.installments,
    permiteVariasNoMes(bill.recurrence_type),
  )
}

// Quinzenal, trimestral, semestral e anual contam a partir de hoje no
// gerador: rodar em outro dia desalinharia o ciclo (a trimestral de outubro
// ganharia novembro). Para completar, essas seguem da última ocorrência.
const PASSO_EM_MESES: Partial<Record<TipoRecorrencia, number>> = { quarterly: 3, semiannual: 6, annual: 12 }

function somarDias(data: string, dias: number): string {
  const d = new Date(`${data}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

/** Próximas datas depois de `ultima`, mantendo o ciclo dela, até `ate` (inclusive). */
export function continuarDatas(
  tipo: TipoRecorrencia, ultima: string, diaDoMes: number | null | undefined, ate: string,
): string[] {
  const datas: string[] = []
  if (tipo === 'biweekly') {
    for (let d = somarDias(ultima, 14); d <= ate; d = somarDias(d, 14)) datas.push(d)
    return datas
  }
  const passo = PASSO_EM_MESES[tipo]
  if (!passo || !diaDoMes) return datas
  let ano = Number(ultima.slice(0, 4))
  let mes = Number(ultima.slice(5, 7)) - 1
  for (;;) {
    mes += passo
    ano += Math.floor(mes / 12)
    mes %= 12
    const dia = Math.min(diaDoMes, lastDayOfMonth(ano, mes))
    const data = `${ano}-${String(mes + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
    if (data > ate) return datas
    datas.push(data)
  }
}

/**
 * Completa os vencimentos de todas as contas ativas. O gerador só rodava na
 * criação e na troca de data: conta criada antes dele ficou sem nenhum
 * vencimento, e as outras param de ter depois de 12 meses. Só insere data que
 * falta, então repetir não duplica nem mexe em pagamento e valor real.
 */
export async function completarOcorrencias(): Promise<number> {
  const [contas]: any = await pool.query(
    `SELECT b.id, b.recurrence_type, b.recurrence_day_of_month, b.recurrence_day_of_week,
            DATE_FORMAT(b.due_date, '%Y-%m-%d') AS due_date, b.amount, b.installments,
            DATE_FORMAT(MAX(o.due_date), '%Y-%m-%d') AS ultima
       FROM bills b
       LEFT JOIN bill_occurrences o ON o.bill_id = b.id
      WHERE b.is_active = 1
      GROUP BY b.id`
  )

  let total = 0
  for (const conta of contas) {
    try {
      const doGerador = datasDoGerador(conta)
      const segueCiclo = conta.ultima && (conta.recurrence_type === 'biweekly' || PASSO_EM_MESES[conta.recurrence_type as TipoRecorrencia])
      const datas = segueCiclo
        ? continuarDatas(conta.recurrence_type, conta.ultima, conta.recurrence_day_of_month, doGerador[doGerador.length - 1] ?? conta.ultima)
        : doGerador
      total += await inserirDatasQueFaltam(
        conta.id, datas, Number(conta.amount), conta.installments,
        permiteVariasNoMes(conta.recurrence_type),
      )
    } catch (err: any) {
      console.error(`[occurrences] erro ao completar bill ${conta.id}:`, err.message)
    }
  }
  return total
}

export interface OcorrenciaParaReconciliar {
  id: string
  due_date: string // YYYY-MM-DD
  paid_at: string | null
}

export interface PlanoReconciliacao {
  /** Ocorrências em aberto que continuam no ciclo, com a data alvo (id preservado). */
  atualizar: Array<{ id: string; due_date: string }>
  /** Ocorrências em aberto excedentes a apagar. Pagas nunca entram aqui. */
  remover: string[]
  /** Datas alvo que precisam de ocorrência nova. */
  inserir: string[]
}

/**
 * Parte pura da regeneração: decide o que fazer com as ocorrências existentes
 * diante das novas datas alvo.
 * - Nunca remove ocorrência paga, mesmo futura.
 * - Semanal/quinzenal: mantém pagas e abertas atrasadas; apaga e recria só as
 *   abertas de hoje em diante.
 * - Demais recorrências: a partir do mês corrente garante no máximo uma
 *   ocorrência por mês. Mês com paga preserva a paga e remove as abertas; mês
 *   com aberta e data alvo atualiza a aberta (preservando o id) e remove
 *   excedentes; mês sem alvo no ciclo remove as abertas; mês já pago não ganha
 *   ocorrência nova.
 */
export function planejarReconciliacao(
  existentes: OcorrenciaParaReconciliar[],
  alvoDatas: string[],
  opcoes: { recorrencia: string; hoje: string },
): PlanoReconciliacao {
  const { recorrencia, hoje } = opcoes
  const alvos = [...new Set(alvoDatas)].sort()
  const atualizar: PlanoReconciliacao['atualizar'] = []
  const remover: string[] = []
  const inserir: string[] = []

  if (permiteVariasNoMes(recorrencia)) {
    const mantidas = new Set<string>()
    for (const o of existentes) {
      if (o.paid_at || o.due_date <= hoje) mantidas.add(o.due_date)
      else remover.push(o.id)
    }
    for (const d of alvos) {
      if (mantidas.has(d)) continue
      inserir.push(d)
      mantidas.add(d)
    }
    return { atualizar, remover, inserir }
  }

  const mesAtual = mesDaData(hoje)
  const mesesComPaga = new Set(
    existentes.filter((o) => o.paid_at).map((o) => mesDaData(o.due_date))
  )
  const abertasAntigas = existentes.filter(
    (o) => !o.paid_at && mesDaData(o.due_date) < mesAtual
  )
  const candidatas = existentes.filter(
    (o) => !o.paid_at && mesDaData(o.due_date) >= mesAtual
  )
  const mesesOcupados = new Set<string>([
    ...mesesComPaga,
    ...abertasAntigas.map((o) => mesDaData(o.due_date)),
  ])

  const alvoPorMes = new Map<string, string>()
  for (const d of alvos) {
    const m = mesDaData(d)
    if (!alvoPorMes.has(m)) alvoPorMes.set(m, d)
  }

  const candidatasPorMes = new Map<string, OcorrenciaParaReconciliar[]>()
  for (const o of candidatas) {
    const m = mesDaData(o.due_date)
    const lista = candidatasPorMes.get(m) ?? []
    lista.push(o)
    candidatasPorMes.set(m, lista)
  }

  for (const [mes, lista] of candidatasPorMes) {
    const alvo = alvoPorMes.get(mes)
    if (mesesComPaga.has(mes) || !alvo) {
      for (const o of lista) remover.push(o.id)
      continue
    }
    const ordenadas = [...lista].sort((a, b) =>
      a.due_date.localeCompare(b.due_date) || a.id.localeCompare(b.id)
    )
    const escolhida = ordenadas.find((o) => o.due_date === alvo) ?? ordenadas[ordenadas.length - 1]
    atualizar.push({ id: escolhida.id, due_date: alvo })
    for (const o of lista) if (o.id !== escolhida.id) remover.push(o.id)
    mesesOcupados.add(mes)
  }

  for (const [mes, data] of alvoPorMes) {
    if (mesesOcupados.has(mes)) continue
    inserir.push(data)
  }
  return { atualizar, remover, inserir }
}

export async function regenerateOccurrencesForBill(
  billId: string,
  bill: {
    recurrence_type: TipoRecorrencia
    recurrence_day_of_month?: number | null
    recurrence_day_of_week?: number | null
    due_date?: string | Date | null
    amount: number
    installments?: number | null
  }
): Promise<void> {
  const today = toDateString(hojeSP())
  const [rows]: any = await pool.query(
    `SELECT o.id, DATE_FORMAT(o.due_date, '%Y-%m-%d') AS due_date, o.paid_at
       FROM bill_occurrences o
      WHERE o.bill_id = ?
      ORDER BY o.due_date ASC, o.id ASC`,
    [billId]
  )
  const existentes: OcorrenciaParaReconciliar[] = rows.map((r: any) => ({
    id: r.id,
    due_date: r.due_date instanceof Date ? toDateString(r.due_date) : String(r.due_date).slice(0, 10),
    paid_at: r.paid_at
      ? (r.paid_at instanceof Date ? r.paid_at.toISOString() : String(r.paid_at))
      : null,
  }))
  const plano = planejarReconciliacao(existentes, datasDoGerador(bill), {
    recorrencia: bill.recurrence_type,
    hoje: today,
  })

  const dueAnterior = new Map(existentes.map((o) => [o.id, o.due_date]))
  const agora = new Date()
  for (const mudanca of plano.atualizar) {
    if (dueAnterior.get(mudanca.id) !== mudanca.due_date) {
      // A data mudou: lembretes ainda agendados ficam para a data antiga.
      // Apaga os agendados (enviados continuam no histórico) para o
      // materializador recriá-los na nova data.
      await pool.query(
        `DELETE FROM notifications WHERE bill_occurrence_id = ? AND status = 'scheduled'`,
        [mudanca.id]
      )
    }
    await pool.query(
      `UPDATE bill_occurrences
          SET due_date = ?, amount = ?, amount_is_actual = 0, updated_at = ?
        WHERE id = ? AND bill_id = ? AND paid_at IS NULL`,
      [mudanca.due_date, bill.amount, agora, mudanca.id, billId]
    )
  }
  if (plano.remover.length) {
    await pool.query(
      `DELETE FROM bill_occurrences WHERE bill_id = ? AND paid_at IS NULL AND id IN (?)`,
      [billId, plano.remover]
    )
  }
  await inserirDatasQueFaltam(
    billId, plano.inserir, bill.amount, bill.installments,
    permiteVariasNoMes(bill.recurrence_type),
  )
}

/**
 * Leva o valor da conta para as ocorrências futuras sem regerá-las — regerar
 * apagaria os lembretes já agendados. Em conta variável, ocorrência com valor
 * real informado fica como está; em conta fixa não existe valor real, então
 * tudo volta para o valor da conta (é o que acontece ao trocar de variável para fixa).
 */
export async function aplicarValorDaConta(billId: string, amount: number, isFixed: boolean): Promise<void> {
  const today = toDateString(hojeSP())
  await pool.query(
    `UPDATE bill_occurrences SET amount = ?, amount_is_actual = 0
      WHERE bill_id = ? AND due_date >= ? AND (amount_is_actual = 0 OR ?)`,
    [amount, billId, today, isFixed ? 1 : 0]
  )
}

/**
 * Desativa conta parcelada que terminou (`parcelamentoEncerrado`): todas as
 * parcelas pagas, ou 30 dias depois do último vencimento. Roda no boot, no tick
 * das 0h e logo depois de marcar uma parcela como paga (com o billId), para a
 * conta quitada sair da lista na hora. Devolve quantas foram desativadas.
 */
export async function encerrarParceladas(billId?: string): Promise<number> {
  const [contas]: any = await pool.query(
    `SELECT b.id, b.installments,
            COUNT(o.id) AS geradas,
            SUM(o.paid_at IS NOT NULL) AS pagas,
            DATE_FORMAT(MAX(o.due_date), '%Y-%m-%d') AS ultimo
       FROM bills b
       LEFT JOIN bill_occurrences o ON o.bill_id = b.id
      WHERE b.is_active = 1 AND b.installments IS NOT NULL ${billId ? 'AND b.id = ?' : ''}
      GROUP BY b.id`,
    billId ? [billId] : [],
  )

  const hoje = toDateString(hojeSP())
  const encerrar = (contas as any[])
    .filter((c) => parcelamentoEncerrado({
      total: Number(c.installments),
      geradas: Number(c.geradas),
      pagas: Number(c.pagas ?? 0),
      ultimoVencimento: c.ultimo,
    }, hoje))
    .map((c) => c.id)

  if (!encerrar.length) return 0
  await pool.query('UPDATE bills SET is_active = 0, updated_at = NOW() WHERE id IN (?)', [encerrar])
  console.log(`[occurrences] ${encerrar.length} conta(s) parcelada(s) encerrada(s)`)
  return encerrar.length
}
