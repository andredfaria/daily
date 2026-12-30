import pool from '../db'
import { desmarcarPaga } from './billPayment'
import { COM_PAGADOR } from './contaVisivel'
import { desmarcarNoDia } from './checklistDia'
import { reativarLembrete } from './lembretes'
import { formatBRL } from './whatsappCommands'

/**
 * /desfazer: guarda o que a última mensagem de cada pessoa gravou e reverte. É
 * uma linha por usuário de propósito: um segundo /desfazer não pode sair
 * apagando o registro anterior, que a pessoa nem lembra qual foi.
 */

export interface MetaPagamento {
  /** Valor e situação antes do pagamento: na variável o /paguei troca a estimativa pelo valor real. */
  valorAntes: number
  realAntes: number
  valorPago: number
  /** A conta parcelada se encerrou com este pagamento. */
  encerrou: boolean
}

export type AcaoSimples =
  | { tipo: 'gasto' | 'nota' | 'lembrar' | 'cancelar' | 'medida'; refId: string }
  | { tipo: 'marcar'; refId: string; meta: { item: string } }
  | { tipo: 'paguei'; refId: string; meta: MetaPagamento }

/** Uma frase pode gravar várias coisas ("45 no mercado e 12 no café"): voltam todas juntas. */
type Tipo = AcaoSimples['tipo'] | 'varias'

const VALIDADE_HORAS = 24

/** Guarda o que a última mensagem gravou. Lista vazia mantém a anterior. */
export async function registrarAcoes(userId: string, acoes: AcaoSimples[]): Promise<void> {
  if (acoes.length === 0) return
  const uma = acoes[0]
  const varias = acoes.length > 1
  const meta = varias ? { acoes } : 'meta' in uma ? uma.meta : null
  await pool.query(
    `INSERT INTO whatsapp_last_actions (user_id, kind, ref_id, meta, created_at, undone_at) VALUES (?, ?, ?, ?, NOW(), NULL)
     ON DUPLICATE KEY UPDATE kind = VALUES(kind), ref_id = VALUES(ref_id), meta = VALUES(meta),
                             created_at = VALUES(created_at), undone_at = NULL`,
    [userId, varias ? 'varias' : uma.tipo, uma.refId, meta && JSON.stringify(meta)],
  )
}

const NADA = `Não há nada para desfazer. O /desfazer vale para o último registro feito por aqui, por até ${VALIDADE_HORAS} horas.`
const JA_DESFEITO = 'O último registro já foi desfeito. Para mudar algo mais antigo, use o app.'

export async function desfazerUltima(userId: string): Promise<string> {
  const [[ultima]]: any = await pool.query(
    `SELECT kind, ref_id, meta, undone_at, created_at >= NOW() - INTERVAL ${VALIDADE_HORAS} HOUR AS no_prazo
       FROM whatsapp_last_actions WHERE user_id = ?`,
    [userId],
  )
  if (!ultima || !Number(ultima.no_prazo)) return NADA
  if (ultima.undone_at) return JA_DESFEITO
  const meta = typeof ultima.meta === 'string' ? JSON.parse(ultima.meta) : ultima.meta
  const texto = await DESFAZER[ultima.kind as Tipo](userId, ultima.ref_id, meta)
  await pool.query('UPDATE whatsapp_last_actions SET undone_at = NOW() WHERE user_id = ? AND ref_id = ?', [userId, ultima.ref_id])
  return texto
}

const DESFAZER: Record<Tipo, (userId: string, refId: string, meta: any) => Promise<string>> = {
  varias: async (userId, _, { acoes }: { acoes: AcaoSimples[] }) => {
    const textos: string[] = []
    // Da última para a primeira, ao contrário de como entraram.
    for (const a of [...acoes].reverse()) textos.push(await DESFAZER[a.tipo](userId, a.refId, 'meta' in a ? a.meta : null))
    return textos.join('\n')
  },

  gasto: async (userId, id) => {
    // Lê antes de apagar: o gasto pode ter sido editado no app depois do comando.
    const [[g]]: any = await pool.query('SELECT description, amount FROM expenses WHERE id = ? AND user_id = ?', [id, userId])
    if (!g) return 'Esse gasto já tinha sido apagado.'
    await pool.query('DELETE FROM expenses WHERE id = ? AND user_id = ?', [id, userId])
    return `↩️ Apaguei: *${g.description}* — ${formatBRL(Number(g.amount))}`
  },

  nota: async (userId, id) => {
    const [r]: any = await pool.query('DELETE FROM notes WHERE id = ? AND user_id = ?', [id, userId])
    return r.affectedRows ? '↩️ Apaguei a última nota.' : 'Essa nota já tinha sido apagada.'
  },

  lembrar: async (userId, id) => {
    const [r]: any = await pool.query("DELETE FROM reminders WHERE id = ? AND user_id = ? AND status = 'active'", [id, userId])
    return r.affectedRows ? '↩️ Apaguei o último lembrete.' : 'Esse lembrete já foi enviado ou cancelado.'
  },

  cancelar: async (userId, id) => (await reativarLembrete(userId, id)
    ? '↩️ O lembrete cancelado voltou a valer.'
    : 'Esse lembrete não pode mais voltar: o horário já passou.'),

  medida: async (userId, id) => {
    const [r]: any = await pool.query('DELETE FROM metric_entries WHERE id = ? AND user_id = ?', [id, userId])
    // Sem nome nem valor: é dado de saúde, e esta resposta vai para o log.
    return r.affectedRows ? '↩️ Apaguei o último registro de medida.' : 'Esse registro já tinha sido apagado.'
  },

  marcar: async (userId, pollId, { item }) => {
    const [[p]]: any = await pool.query('SELECT 1 FROM checklist_daily_polls WHERE id = ? AND user_id = ?', [pollId, userId])
    if (!p) return 'Esse checklist não existe mais.'
    const dia = await desmarcarNoDia(pollId, item)
    return `↩️ Desmarquei: *${item}* (${dia.completed_count}/${dia.total_count})`
  },

  paguei: async (userId, occurrenceId, meta: MetaPagamento) => {
    const [[o]]: any = await pool.query(
      `SELECT b.id, b.name, o.paid_at, o.paid_source, pg.user_id AS pagador
         FROM bill_occurrences o JOIN bills b ON b.id = o.bill_id ${COM_PAGADOR} WHERE o.id = ?`, [occurrenceId])
    if (!o) return 'Esse vencimento não existe mais.'
    // Desfeita e paga de novo (no app ou por outra pessoa do grupo): esse
    // pagamento não é mais o desta mensagem.
    if (!o.paid_at || o.paid_source !== 'whatsapp' || o.pagador !== userId) return `O pagamento de *${o.name}* já foi alterado no app.`

    const ocorrencia = await desmarcarPaga(occurrenceId, userId)
    // "/paguei luz 1874" digitado errado: sem devolver o valor de antes, o erro
    // ficaria como valor real do mês. Valor corrigido no app depois não é mexido.
    if (ocorrencia.amount === meta.valorPago) {
      await pool.query('UPDATE bill_occurrences SET amount = ?, amount_is_actual = ? WHERE id = ?', [meta.valorAntes, meta.realAntes, occurrenceId])
    }
    if (meta.encerrou) await pool.query('UPDATE bills SET is_active = 1, updated_at = NOW() WHERE id = ?', [o.id])
    return `↩️ *${o.name}* voltou para em aberto.`
  },
}
