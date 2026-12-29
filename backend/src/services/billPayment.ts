import pool from '../db'
import { COM_PAGADOR, primeiroNome } from './contaVisivel'
import { encerrarParceladas } from './occurrenceGenerator'
import { getTodaySaoPaulo } from './notificationMaterializer'
import { diaDoMesNoMes, mesDaData, permiteVariasNoMes } from './recorrenciaContas'
import type { TipoRecorrencia } from './recorrenciaContas'

export { diaDoMesNoMes, mesDaData, permiteVariasNoMes }
export type { TipoRecorrencia }

// Pagamento de conta: marca o vencimento (bill_occurrences) como pago.
// Paga = paid_at preenchido; não há coluna de status. Quem chama confere se a
// pessoa vê a conta (contaVisivel) — rota ou comando do WhatsApp.
//
// Regra de recorrência: semanal e quinzenal podem ter várias ocorrências (e
// pagamentos) no mesmo mês; todas as outras contas têm no máximo uma paga por
// mês (ver permiteVariasNoMes).

export type OrigemPagamento = 'app' | 'whatsapp'

export interface OcorrenciaPaga {
  id: string
  bill_id: string
  due_date: string // YYYY-MM-DD
  amount: number
  amount_is_actual: number
  paid_at: string | null // instante em ISO 8601 (UTC)
  paid_source: OrigemPagamento | null
  /** Quem pagou, quando foi outra pessoa do grupo. */
  paid_by_name: string | null
}

export type CodigoErroPagamento = 'nao_encontrada' | 'ja_paga_no_mes'

const MENSAGENS_ERRO: Record<CodigoErroPagamento, string> = {
  nao_encontrada: 'Ocorrência não encontrada',
  ja_paga_no_mes: 'Esta conta já foi paga neste mês',
}

export class ErroPagamento extends Error {
  constructor(public readonly codigo: CodigoErroPagamento) {
    super(MENSAGENS_ERRO[codigo])
    this.name = 'ErroPagamento'
  }
}

// Dia 1º do mês de uma data YYYY-MM-DD.
export function primeiroDiaDoMes(hoje: string): string {
  return `${hoje.slice(0, 7)}-01`
}

const COLUNAS = `o.id, o.bill_id, DATE_FORMAT(o.due_date, '%Y-%m-%d') AS due_date, o.amount,
                 o.amount_is_actual, o.paid_at, o.paid_source, pg.user_id AS pagador, ${primeiroNome('up')} AS nome_do_pagador`
const COM_NOME_DO_PAGADOR = `${COM_PAGADOR} LEFT JOIN users up ON up.id = pg.user_id`

// O mysql2 devolve DECIMAL como string e DATETIME como Date.
function paraOcorrencia(r: any, quemVe: string): OcorrenciaPaga {
  return {
    id: r.id,
    bill_id: r.bill_id,
    due_date: r.due_date,
    amount: Number(r.amount),
    amount_is_actual: Number(r.amount_is_actual) ? 1 : 0,
    paid_at: r.paid_at instanceof Date ? r.paid_at.toISOString() : (r.paid_at ?? null),
    paid_source: r.paid_source ?? null,
    paid_by_name: r.paid_at && r.pagador && r.pagador !== quemVe ? r.nome_do_pagador : null,
  }
}

async function buscar(occurrenceId: string, quemVe: string): Promise<OcorrenciaPaga> {
  const [rows]: any = await pool.query(
    `SELECT ${COLUNAS} FROM bill_occurrences o ${COM_NOME_DO_PAGADOR} WHERE o.id = ?`,
    [occurrenceId]
  )
  if (!rows.length) throw new ErroPagamento('nao_encontrada')
  return paraOcorrencia(rows[0], quemVe)
}

// Marca a ocorrência como paga por `userId` em transação, travando a linha da
// conta para serializar pagamentos simultâneos de ocorrências diferentes dela.
// Conta que não permite várias no mês lança ErroPagamento('ja_paga_no_mes') se
// já existe outra ocorrência paga no mesmo mês (pelo mês do vencimento).
// Conta variável aceita amount ausente: mantém o valor e a marcação de
// estimativa atuais (fluxo de um clique). Com amount, grava o valor real e
// amount_is_actual = 1. Conta fixa ignora amount.
// Marcar de novo uma ocorrência já paga mantém quem pagou, a data e a origem do
// primeiro pagamento; na variável, o valor informado substitui o anterior.
// Marca notifications 'scheduled' da ocorrência como 'skipped'.
export async function marcarPaga(
  occurrenceId: string, userId: string, origem: OrigemPagamento, amount?: number | null,
): Promise<OcorrenciaPaga> {
  let billId = ''
  const conn = await pool.getConnection()
  try {
    // READ COMMITTED + leituras FOR UPDATE: depois de esperar o lock da conta,
    // as consultas seguintes enxergam o pagamento que a outra transação acabou
    // de commitar (no REPEATABLE READ o snapshot antigo esconderia o paid_at).
    await conn.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED')
    await conn.beginTransaction()

    const [occInicial]: any = await conn.query(
      'SELECT bill_id FROM bill_occurrences WHERE id = ?',
      [occurrenceId]
    )
    if (!occInicial.length) throw new ErroPagamento('nao_encontrada')
    billId = occInicial[0].bill_id

    const [contas]: any = await conn.query(
      'SELECT id, is_fixed, recurrence_type FROM bills WHERE id = ? FOR UPDATE',
      [billId]
    )
    if (!contas.length) throw new ErroPagamento('nao_encontrada')
    const conta = contas[0]
    const variavel = !Number(conta.is_fixed)

    // Relê a ocorrência depois do lock: pode ter sido editada/removida enquanto
    // esperava a conta ser liberada.
    const [occRows]: any = await conn.query(
      `SELECT id, DATE_FORMAT(due_date, '%Y-%m-%d') AS due_date
         FROM bill_occurrences WHERE id = ? AND bill_id = ? FOR UPDATE`,
      [occurrenceId, billId]
    )
    if (!occRows.length) throw new ErroPagamento('nao_encontrada')
    const dueDate: string = occRows[0].due_date

    if (!permiteVariasNoMes(conta.recurrence_type)) {
      const [outrasPagas]: any = await conn.query(
        `SELECT id FROM bill_occurrences
          WHERE bill_id = ? AND id <> ? AND paid_at IS NOT NULL
            AND DATE_FORMAT(due_date, '%Y-%m') = DATE_FORMAT(?, '%Y-%m')
          FOR UPDATE`,
        [billId, occurrenceId, dueDate]
      )
      if (outrasPagas.length) throw new ErroPagamento('ja_paga_no_mes')
    }

    const agora = new Date()
    // paid_source vem antes de paid_at: o MySQL avalia o SET da esquerda para a
    // direita, e o IF precisa enxergar o paid_at ainda sem a gravação nova.
    const sets = [
      'paid_source = IF(paid_at IS NULL, ?, paid_source)',
      'paid_at = COALESCE(paid_at, ?)',
      'updated_at = ?',
    ]
    const valores: any[] = [origem, agora, agora]
    if (variavel && amount !== null && amount !== undefined) {
      sets.push('amount = ?', 'amount_is_actual = 1')
      valores.push(amount)
    }
    valores.push(occurrenceId)
    await conn.query(`UPDATE bill_occurrences SET ${sets.join(', ')} WHERE id = ?`, valores)

    // Lembrete que ainda não saiu deixa de sair. O dispatcher também confere
    // paid_at, para o que já estava sendo processado.
    await conn.query(
      `UPDATE notifications SET status = 'skipped', updated_at = ?
        WHERE bill_occurrence_id = ? AND status = 'scheduled'`,
      [agora, occurrenceId]
    )

    await registrarPagamento(occurrenceId, conn, userId)
    await conn.commit()
  } catch (err) {
    await conn.rollback().catch(() => {})
    throw err
  } finally {
    conn.release()
  }

  // Última parcela paga: a conta parcelada fecha na hora, sem esperar o tick
  // das 0h. Falhar aqui não desfaz o pagamento; o tick tenta de novo.
  await encerrarParceladas(billId)
    .catch((err: any) => console.error('[billPayment] erro ao encerrar parcelada:', err.message))
  return buscar(occurrenceId, userId)
}

type Consulta = { query: (sql: string, valores?: any) => Promise<any> }

// Grava (ou atualiza) o registro do pagamento em bill_payments com nome,
// categoria e valor de agora. O registro é de quem pagou, que numa conta
// compartilhada pode não ser quem cadastrou. Marcar de novo atualiza o valor e
// mantém quem pagou e a data. Também chamada quando o valor real de uma
// ocorrência já paga muda.
// Aceita a conexão da transação em andamento (marcarPaga); sem ela usa o pool.
export async function registrarPagamento(
  occurrenceId: string, conn: Consulta = pool, pagador: string | null = null,
): Promise<void> {
  // Categoria criada (chave = id, 36 caracteres) só existe para quem criou.
  await conn.query(
    `INSERT INTO bill_payments (user_id, occurrence_id, bill_id, bill_name, category, due_date, amount, paid_at, source)
     SELECT q.pagador, o.id, b.id, b.name,
            IF(q.pagador <> b.user_id AND CHAR_LENGTH(b.category) = 36, 'outro', COALESCE(b.category, 'outro')),
            o.due_date, o.amount, o.paid_at, COALESCE(o.paid_source, 'app')
       FROM bill_occurrences o
       JOIN bills b ON b.id = o.bill_id
       JOIN (SELECT o2.id, COALESCE(pg.user_id, ?, b2.user_id) AS pagador
               FROM bill_occurrences o2
               JOIN bills b2 ON b2.id = o2.bill_id
               LEFT JOIN bill_payments pg ON pg.occurrence_id = o2.id
              WHERE o2.id = ?) q ON q.id = o.id
      WHERE o.id = ? AND o.paid_at IS NOT NULL
     ON DUPLICATE KEY UPDATE amount = VALUES(amount), bill_name = VALUES(bill_name), category = VALUES(category)`,
    [pagador, occurrenceId, occurrenceId]
  )
}

// Zera paid_at/paid_source e apaga o registro em bill_payments. Valor real
// informado continua. Lembrete já pulado não volta; os dos dias seguintes
// voltam a ser criados.
export async function desmarcarPaga(occurrenceId: string, userId: string): Promise<OcorrenciaPaga> {
  await pool.query(
    'UPDATE bill_occurrences SET paid_at = NULL, paid_source = NULL, updated_at = ? WHERE id = ?',
    [new Date(), occurrenceId]
  )
  await pool.query('DELETE FROM bill_payments WHERE occurrence_id = ?', [occurrenceId])
  return buscar(occurrenceId, userId)
}

// Vencimento atual entre as ocorrências da conta a partir do dia 1º do mês
// (em ordem de data):
// - Semanal/quinzenal: a primeira do mês ainda em aberto, mesmo atrasada; com
//   o mês todo pago, a última do mês. Pagar a semana 1 libera a semana 2.
// - Demais recorrências (no máximo uma paga por mês): se o mês já tem alguma
//   ocorrência paga, devolve a paga (preferindo a que casa com o dia de
//   vencimento atual, senão a paga mais recente) — não cai numa ocorrência
//   antiga em aberto do mesmo mês. Sem paga no mês, a primeira em aberto;
//   sem vencimento no mês, o próximo.
export function escolherOcorrenciaAtual<T extends { due_date: string; paid_at: string | null }>(
  ocorrencias: T[], hoje: string, recorrencia: TipoRecorrencia | string | null | undefined,
  diaDoVencimento?: number | null,
): T | null {
  const mes = mesDaData(hoje)
  const doMes = ocorrencias.filter((o) => mesDaData(o.due_date) === mes)
  if (!permiteVariasNoMes(recorrencia)) {
    const pagas = doMes.filter((o) => o.paid_at)
    if (pagas.length) {
      const casaDia = diaDoVencimento != null
        ? pagas.find((o) => Number(o.due_date.slice(8, 10)) === diaDoMesNoMes(diaDoVencimento, mesDaData(o.due_date)))
        : undefined
      return casaDia ?? pagas[pagas.length - 1]
    }
  }
  return doMes.find((o) => !o.paid_at) ?? doMes[doMes.length - 1] ?? ocorrencias[0] ?? null
}

// Vencimento atual de várias contas (regra de escolherOcorrenciaAtual), como
// `userId` o vê. Conta sem ocorrência fica de fora.
export async function ocorrenciasAtuaisDasContas(
  billIds: string[], userId: string,
): Promise<Record<string, OcorrenciaPaga>> {
  const porConta: Record<string, OcorrenciaPaga> = {}
  if (!billIds.length) return porConta
  const hoje = getTodaySaoPaulo()
  const [rows]: any = await pool.query(
    `SELECT ${COLUNAS}, b.recurrence_type, b.recurrence_day_of_month
       FROM bill_occurrences o
       JOIN bills b ON b.id = o.bill_id
       ${COM_NOME_DO_PAGADOR}
      WHERE o.bill_id IN (?) AND o.due_date >= ?
      ORDER BY o.due_date ASC`,
    [billIds, primeiroDiaDoMes(hoje)]
  )
  const listas: Record<string, OcorrenciaPaga[]> = {}
  const regras: Record<string, { recorrencia: string; dia: number | null }> = {}
  for (const r of rows) {
    (listas[r.bill_id] ??= []).push(paraOcorrencia(r, userId))
    regras[r.bill_id] = {
      recorrencia: r.recurrence_type,
      dia: r.recurrence_day_of_month == null ? null : Number(r.recurrence_day_of_month),
    }
  }
  for (const [billId, lista] of Object.entries(listas)) {
    const regra = regras[billId]
    const atual = escolherOcorrenciaAtual(lista, hoje, regra?.recorrencia, regra?.dia)
    if (atual) porConta[billId] = atual
  }
  return porConta
}

// Vencimento atual da conta (regra de escolherOcorrenciaAtual) ou null.
export async function ocorrenciaAtualDaConta(billId: string, userId: string): Promise<OcorrenciaPaga | null> {
  return (await ocorrenciasAtuaisDasContas([billId], userId))[billId] ?? null
}
