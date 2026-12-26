import pool from '../db'
import { ErroPagamento, OcorrenciaPaga, desmarcarPaga } from './billPayment'
import { reativarLembrete } from './lembreteStore'
import { formatBRL, lerListaJson } from './whatsappCommands'

/**
 * /desfazer: guarda o último registro que cada usuário fez pelo WhatsApp e o
 * reverte. É uma linha por usuário de propósito: um segundo /desfazer não pode
 * sair apagando o registro anterior, que a pessoa nem lembra qual foi.
 */

export type AcaoDesfazivel =
  | { tipo: 'gasto' | 'nota' | 'lembrar' | 'cancelar' | 'medida'; refId: string }
  | { tipo: 'marcar'; refId: string; meta: { item: string } }
  | { tipo: 'paguei'; refId: string; meta: MetaPagamento }

export interface MetaPagamento {
  /** Valor e situação antes do pagamento: na variável o /paguei troca a estimativa pelo valor real. */
  valorAntes: number
  realAntes: number
  valorPago: number
  /** A conta parcelada se encerrou com este pagamento. */
  encerrou: boolean
}

export async function guardarUltimaAcao(userId: string, acao: AcaoDesfazivel): Promise<void> {
  const meta = 'meta' in acao ? JSON.stringify(acao.meta) : null
  await pool.query(
    `INSERT INTO whatsapp_last_actions (user_id, kind, ref_id, meta, created_at, undone_at)
     VALUES (?, ?, ?, ?, NOW(), NULL)
     ON DUPLICATE KEY UPDATE kind = VALUES(kind), ref_id = VALUES(ref_id), meta = VALUES(meta),
                             created_at = VALUES(created_at), undone_at = NULL`,
    [userId, acao.tipo, acao.refId, meta],
  )
}

const NADA = 'Não há nada para desfazer. O /desfazer vale para o último registro feito por aqui, por até 24 horas.'
const JA_DESFEITO = 'O último registro já foi desfeito. Para mudar algo mais antigo, use o app.'

export async function desfazerUltimaAcao(userId: string): Promise<string> {
  const [rows]: any = await pool.query(
    `SELECT kind, ref_id, meta, undone_at, created_at >= NOW() - INTERVAL 24 HOUR AS no_prazo
       FROM whatsapp_last_actions WHERE user_id = ?`,
    [userId],
  )
  const acao = rows[0]
  if (!acao || !Number(acao.no_prazo)) return NADA
  if (acao.undone_at) return JA_DESFEITO

  const meta = typeof acao.meta === 'string' ? JSON.parse(acao.meta) : acao.meta
  let texto: string
  if (acao.kind === 'gasto') texto = await desfazerGasto(userId, acao.ref_id)
  else if (acao.kind === 'nota') texto = await desfazerNota(userId, acao.ref_id)
  else if (acao.kind === 'lembrar') texto = await desfazerLembrete(userId, acao.ref_id)
  else if (acao.kind === 'cancelar') {
    texto = await reativarLembrete(userId, acao.ref_id)
      ? '↩️ O lembrete cancelado voltou a valer.'
      : 'Esse lembrete não pode mais voltar: o horário já passou.'
  } else if (acao.kind === 'medida') texto = await desfazerMedida(userId, acao.ref_id)
  else if (acao.kind === 'marcar') texto = await desfazerMarcacao(userId, acao.ref_id, meta.item)
  else texto = await desfazerPagamento(userId, acao.ref_id, meta)

  await pool.query(
    'UPDATE whatsapp_last_actions SET undone_at = NOW() WHERE user_id = ? AND ref_id = ?',
    [userId, acao.ref_id],
  )
  return texto
}

async function desfazerGasto(userId: string, id: string): Promise<string> {
  // Lê antes de apagar: o gasto pode ter sido editado no app depois do comando.
  const [rows]: any = await pool.query('SELECT description, amount FROM expenses WHERE id = ? AND user_id = ?', [id, userId])
  if (!rows.length) return 'Esse gasto já tinha sido apagado.'
  await pool.query('DELETE FROM expenses WHERE id = ? AND user_id = ?', [id, userId])
  return `↩️ Apaguei: *${rows[0].description}* — ${formatBRL(Number(rows[0].amount))}`
}

async function desfazerNota(userId: string, id: string): Promise<string> {
  const [r]: any = await pool.query('DELETE FROM notes WHERE id = ? AND user_id = ?', [id, userId])
  return r.affectedRows ? '↩️ Apaguei a última nota.' : 'Essa nota já tinha sido apagada.'
}

async function desfazerLembrete(userId: string, id: string): Promise<string> {
  const [r]: any = await pool.query("DELETE FROM reminders WHERE id = ? AND user_id = ? AND status = 'active'", [id, userId])
  return r.affectedRows ? '↩️ Apaguei o último lembrete.' : 'Esse lembrete já foi enviado ou cancelado.'
}

async function desfazerMedida(userId: string, id: string): Promise<string> {
  const [r]: any = await pool.query('DELETE FROM metric_entries WHERE id = ? AND user_id = ?', [id, userId])
  // Sem nome nem valor: é dado de saúde, e esta resposta vai para o log.
  return r.affectedRows ? '↩️ Apaguei o último registro de medida.' : 'Esse registro já tinha sido apagado.'
}

async function desfazerMarcacao(userId: string, pollId: string, item: string): Promise<string> {
  const [rows]: any = await pool.query(
    'SELECT selected_options, command_marked, total_count FROM checklist_daily_polls WHERE id = ? AND user_id = ?',
    [pollId, userId],
  )
  if (!rows.length) return 'Esse checklist não existe mais.'

  const marcados = lerListaJson(rows[0].selected_options)
  if (!marcados.includes(item)) return `*${item}* já não estava marcado.`
  const restantes = marcados.filter((i) => i !== item)
  const total = Number(rows[0].total_count) || 1
  await pool.query(
    `UPDATE checklist_daily_polls
        SET selected_options = ?, command_marked = ?, completed_count = ?, completion_pct = ?, status = ?
      WHERE id = ?`,
    [
      JSON.stringify(restantes),
      JSON.stringify(lerListaJson(rows[0].command_marked).filter((i) => i !== item)),
      restantes.length,
      Math.min(Math.round((restantes.length / total) * 10000) / 100, 100),
      restantes.length >= total ? 'completed' : 'sent',
      pollId,
    ],
  )
  return `↩️ Desmarquei: *${item}* (${restantes.length}/${total})`
}

async function desfazerPagamento(userId: string, occurrenceId: string, meta: MetaPagamento): Promise<string> {
  const [rows]: any = await pool.query(
    `SELECT b.id AS bill_id, b.name, o.amount, o.paid_at, o.paid_source
       FROM bill_occurrences o JOIN bills b ON b.id = o.bill_id
      WHERE o.id = ? AND b.user_id = ?`,
    [occurrenceId, userId],
  )
  if (!rows.length) return 'Esse vencimento não existe mais.'
  const { bill_id: billId, name: nome } = rows[0]
  // Desfeita e paga de novo pelo app: esse pagamento não é mais o do WhatsApp.
  if (!rows[0].paid_at || rows[0].paid_source !== 'whatsapp') return `O pagamento de *${nome}* já foi alterado no app.`

  let ocorrencia: OcorrenciaPaga
  try {
    ocorrencia = await desmarcarPaga(occurrenceId)
  } catch (err) {
    if (err instanceof ErroPagamento) return 'Esse vencimento não existe mais.'
    throw err
  }
  // "/paguei luz 1874" digitado errado: sem devolver o valor de antes, o erro
  // ficaria como valor real do mês. Valor corrigido no app depois não é mexido.
  if (ocorrencia.amount === meta.valorPago) {
    await pool.query(
      'UPDATE bill_occurrences SET amount = ?, amount_is_actual = ? WHERE id = ?',
      [meta.valorAntes, meta.realAntes, occurrenceId],
    )
  }
  if (meta.encerrou) await pool.query('UPDATE bills SET is_active = 1, updated_at = NOW() WHERE id = ?', [billId])
  return `↩️ *${nome}* voltou para em aberto.`
}
