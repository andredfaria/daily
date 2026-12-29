import pool from '../db'
import { desmarcarPaga } from './billPayment'
import { COM_PAGADOR } from './contaVisivel'
import { desmarcarNoDia } from './checklistDia'
import { formatBRL } from './whatsappCommands'

/**
 * /desfazer: guarda só a última gravação feita por comando do WhatsApp. Desfazer
 * apaga o registro, então mandar de novo não desce para a anterior.
 */
export type AcaoSimples =
  | { acao: 'gasto'; messageRef: string }
  | { acao: 'marcar'; pollId: string; item: string }
  | { acao: 'paguei'; occurrenceId: string; valorAntes: number; realAntes: boolean }
  | { acao: 'lembrar'; messageRef: string }
  | { acao: 'nota'; messageRef: string }

/** Uma frase pode gravar várias coisas ("45 no mercado e 12 no café"): voltam todas juntas. */
type AcaoDesfazivel = AcaoSimples | { acao: 'varias'; acoes: AcaoSimples[] }

/** Depois disso é mais provável que a pessoa esteja se referindo a outra coisa. */
const VALIDADE_HORAS = 24

/** Guarda o que a última mensagem gravou. Lista vazia mantém a anterior. */
export async function registrarAcoes(userId: string, acoes: AcaoSimples[]): Promise<void> {
  if (acoes.length === 0) return
  const { acao, ...ref }: AcaoDesfazivel = acoes.length === 1 ? acoes[0] : { acao: 'varias', acoes }
  await pool.query(
    `INSERT INTO last_commands (user_id, action, ref) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE action = VALUES(action), ref = VALUES(ref), created_at = CURRENT_TIMESTAMP`,
    [userId, acao, JSON.stringify(ref)],
  )
}

const NADA = 'Nada para desfazer: só vale para o último lançamento feito por aqui nas últimas 24 horas.'

export async function desfazerUltima(userId: string): Promise<string> {
  const [[ultima]]: any = await pool.query(
    `SELECT action, ref FROM last_commands WHERE user_id = ? AND created_at >= NOW() - INTERVAL ${VALIDADE_HORAS} HOUR`,
    [userId],
  )
  if (!ultima) return NADA
  const ref = typeof ultima.ref === 'string' ? JSON.parse(ultima.ref) : ultima.ref
  const texto = await DESFAZER[ultima.action as AcaoDesfazivel['acao']]?.(userId, ref)
  await pool.query('DELETE FROM last_commands WHERE user_id = ?', [userId])
  return texto ?? NADA
}

/** Cada uma devolve o texto, ou null se o que ia desfazer já não existe. */
const DESFAZER: Record<AcaoDesfazivel['acao'], (userId: string, ref: any) => Promise<string | null>> = {
  varias: async (userId, { acoes }: { acoes: AcaoSimples[] }) => {
    const textos: string[] = []
    // Da última para a primeira, ao contrário de como entraram.
    for (const { acao, ...ref } of [...acoes].reverse()) {
      const texto = await DESFAZER[acao](userId, ref)
      if (texto) textos.push(texto)
    }
    return textos.length > 0 ? textos.join('\n') : null
  },

  gasto: async (userId, { messageRef }) => {
    const [[g]]: any = await pool.query(
      'SELECT id, amount, description FROM expenses WHERE user_id = ? AND message_ref = ?', [userId, messageRef])
    if (!g) return null
    await pool.query('DELETE FROM expenses WHERE id = ?', [g.id])
    return `↩️ Apaguei o gasto *${g.description}* de ${formatBRL(Number(g.amount))}.`
  },

  lembrar: async (userId, { messageRef }) => {
    const [r]: any = await pool.query('DELETE FROM reminders WHERE user_id = ? AND message_ref = ?', [userId, messageRef])
    return r.affectedRows > 0 ? '↩️ Apaguei o lembrete.' : null
  },

  nota: async (userId, { messageRef }) => {
    const [r]: any = await pool.query('DELETE FROM journal_entries WHERE user_id = ? AND message_ref = ?', [userId, messageRef])
    return r.affectedRows > 0 ? '↩️ Apaguei a nota do diário.' : null
  },

  marcar: async (userId, { pollId, item }) => {
    const [[p]]: any = await pool.query('SELECT 1 FROM checklist_daily_polls WHERE id = ? AND user_id = ?', [pollId, userId])
    if (!p) return null
    await desmarcarNoDia(pollId, item)
    return `↩️ Desmarquei *${item}*.`
  },

  paguei: async (userId, { occurrenceId, valorAntes, realAntes }) => {
    // O pagamento é de quem pagou, mesmo quando a conta é de outra pessoa do grupo.
    const [[o]]: any = await pool.query(
      `SELECT b.id, b.name FROM bill_occurrences o JOIN bills b ON b.id = o.bill_id ${COM_PAGADOR}
        WHERE o.id = ? AND pg.user_id = ? AND o.paid_at IS NOT NULL`, [occurrenceId, userId])
    if (!o) return null
    await desmarcarPaga(occurrenceId, userId)
    // O valor pago informado no comando também volta atrás.
    await pool.query('UPDATE bill_occurrences SET amount = ?, amount_is_actual = ? WHERE id = ?', [valorAntes, realAntes ? 1 : 0, occurrenceId])
    // Pagar a última parcela encerra a conta: sem reabrir, ela sumiria da lista.
    await pool.query('UPDATE bills SET is_active = 1 WHERE id = ? AND installments IS NOT NULL', [o.id])
    return `↩️ *${o.name}* voltou a ficar em aberto.`
  },
}
