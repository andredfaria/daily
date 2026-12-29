import pool from '../db'
import { registrarAtividade } from './activityLog'
import { ddmm, relogioSP } from './datas'
import { Lembrete, Repeticao, proximoDisparo, quandoPorExtenso, rotuloRepeticao } from './lembreteTexto'
import { claimMessage, releaseMessageClaimIfUndelivered } from './messageClaim'
import { sendWhatsAppText } from './waha'
import { normalizarDias } from './checklistRecurrence'
import { RODAPE_DESFAZER } from './whatsappCommands'

/** Lembretes livres: banco e envio. A leitura do texto fica em lembreteTexto.ts. */

export interface LembreteSalvo {
  id: string
  texto: string
  /** Próximo envio (ISO, UTC). */
  quando: string
  /** Dia e hora em São Paulo, prontos para o formulário. */
  data: string
  hora: string
  repeticao: Repeticao
  /** "todo dia", "toda terça e quinta"; vazio quando não repete. */
  rotulo: string
  ativo: boolean
  enviadoEm: string | null
}

/** Teto por usuário: cada lembrete recorrente é um envio por dia, para sempre. */
export const MAX_LEMBRETES_ATIVOS = 100

const COLUNAS = 'id, user_id, text, remind_at, recurrence, week_days, month_day, is_active, last_sent_at'

const repeticaoDaLinha = (r: any): Repeticao =>
  r.recurrence === 'weekly' ? { tipo: 'weekly', dias: normalizarDias(r.week_days) ?? [] }
    : r.recurrence === 'monthly' ? { tipo: 'monthly', dia: Number(r.month_day) }
      : { tipo: 'once' }

const colunasDaRepeticao = (rep: Repeticao): [string, string | null, number | null] => [
  rep.tipo, rep.tipo === 'weekly' ? JSON.stringify(rep.dias) : null, rep.tipo === 'monthly' ? rep.dia : null,
]

function daLinha(r: any): LembreteSalvo {
  const quando = new Date(r.remind_at)
  const repeticao = repeticaoDaLinha(r)
  return {
    id: r.id,
    texto: r.text,
    quando: quando.toISOString(),
    ...relogioSP(quando),
    repeticao,
    rotulo: rotuloRepeticao(repeticao),
    ativo: !!r.is_active,
    enviadoEm: r.last_sent_at ? new Date(r.last_sent_at).toISOString() : null,
  }
}

/** Os que ainda vão sair e, à parte, os últimos que já saíram. */
export async function listarLembretes(userId: string): Promise<{ proximos: LembreteSalvo[]; enviados: LembreteSalvo[] }> {
  const [[proximos], [enviados]]: any = await Promise.all([
    pool.query(`SELECT ${COLUNAS} FROM reminders WHERE user_id = ? AND is_active = 1 ORDER BY remind_at LIMIT ${MAX_LEMBRETES_ATIVOS}`, [userId]),
    pool.query(`SELECT ${COLUNAS} FROM reminders WHERE user_id = ? AND is_active = 0 ORDER BY remind_at DESC LIMIT 10`, [userId]),
  ])
  return { proximos: proximos.map(daLinha), enviados: enviados.map(daLinha) }
}

export async function contarLembretesAtivos(userId: string): Promise<number> {
  const [[{ total }]]: any = await pool.query('SELECT COUNT(*) AS total FROM reminders WHERE user_id = ? AND is_active = 1', [userId])
  return Number(total)
}

export async function criarLembrete(userId: string, l: Lembrete, messageRef: string | null = null): Promise<void> {
  await pool.query(
    `INSERT INTO reminders (user_id, text, remind_at, recurrence, week_days, month_day, source, message_ref)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE id = id`,
    [userId, l.texto, l.quando, ...colunasDaRepeticao(l.repeticao), messageRef ? 'whatsapp' : 'app', messageRef],
  )
}

/** Editar reativa: mudar a data de um que já saiu é marcar de novo. */
export async function editarLembrete(userId: string, id: string, l: Lembrete): Promise<boolean> {
  const [r]: any = await pool.query(
    `UPDATE reminders SET text = ?, remind_at = ?, recurrence = ?, week_days = ?, month_day = ?, is_active = 1
      WHERE id = ? AND user_id = ?`,
    [l.texto, l.quando, ...colunasDaRepeticao(l.repeticao), id, userId],
  )
  return r.affectedRows > 0
}

export async function apagarLembrete(userId: string, id: string): Promise<boolean> {
  const [r]: any = await pool.query('DELETE FROM reminders WHERE id = ? AND user_id = ?', [id, userId])
  return r.affectedRows > 0
}

/** Passado disso, a mensagem diz a hora em que deveria ter saído. */
const ATRASO_TOLERADO_MS = 10 * 60_000

/**
 * Envia o lembrete de um horário. A chave é `id:minuto` porque o recorrente
 * manda o mesmo lembrete várias vezes. Também é o que a fila de reenvio chama.
 */
export async function enviarLembrete(userId: string, refKey: string): Promise<void> {
  const [id, minuto] = refKey.split(':')
  const [[r]]: any = await pool.query(
    `SELECT l.text, u.whatsapp_number FROM reminders l JOIN users u ON u.id = l.user_id
      WHERE l.id = ? AND l.user_id = ? AND u.is_active = 1 AND u.whatsapp_alerts_enabled = 1`,
    [id, userId],
  )
  if (!r?.whatsapp_number) {
    void registrarAtividade({ userId, kind: 'msg_enviada', status: 'ignorado', ref: 'lembrete', error: 'apagado ou avisos do WhatsApp desligados' })
    return
  }
  if (!await claimMessage(userId, 'reminder', refKey)) {
    void registrarAtividade({ userId, kind: 'msg_enviada', status: 'ignorado', ref: 'lembrete', error: 'trava já tomada' })
    return
  }

  const era = new Date(Number(minuto) * 60_000)
  const agora = new Date()
  const { data, hora } = relogioSP(era)
  const dia = data === relogioSP(agora).data ? '' : ` de ${ddmm(data)}`
  const atraso = agora.getTime() - era.getTime() > ATRASO_TOLERADO_MS ? `\n\n_Era para as ${hora}${dia}. O envio atrasou._` : ''
  try {
    await sendWhatsAppText(r.whatsapp_number, `⏰ *Lembrete:* ${r.text}${atraso}`, { userId, tipo: 'lembrete', privado: true })
  } catch (err) {
    await releaseMessageClaimIfUndelivered(userId, 'reminder', refKey, err)
    throw err
  }
}

/** Manda o que venceu e já deixa marcada a próxima vez. Roda no tick de minuto. */
export async function enviarLembretesVencidos(): Promise<number> {
  const agora = new Date()
  const [rows]: any = await pool.query(
    `SELECT ${COLUNAS} FROM reminders WHERE is_active = 1 AND remind_at <= ? ORDER BY remind_at LIMIT 200`,
    [agora],
  )
  let enviados = 0
  for (const r of rows) {
    const quando = new Date(r.remind_at)
    const repeticao = repeticaoDaLinha(r)
    // Depois de uma queda sai um aviso só, não um por dia perdido.
    const proximo = repeticao.tipo === 'once' ? null : proximoDisparo(repeticao, relogioSP(quando).hora, agora)
    // Anda antes de enviar: a falha certa vai para a fila de reenvio, e este
    // UPDATE decide qual instância fica com o envio.
    const [pego]: any = await pool.query(
      'UPDATE reminders SET remind_at = ?, is_active = ?, last_sent_at = ? WHERE id = ? AND is_active = 1 AND remind_at = ?',
      [proximo ?? quando, proximo ? 1 : 0, agora, r.id, r.remind_at],
    )
    if (pego.affectedRows === 0) continue
    enviados++
    try {
      await enviarLembrete(r.user_id, `${r.id}:${Math.floor(quando.getTime() / 60_000)}`)
    } catch (err: any) {
      console.error(`[lembretes] erro ao enviar ${r.id}:`, err.message)
    }
  }
  return enviados
}

// --- Textos do WhatsApp ---

const comRepeticao = (quando: Date, rep: Repeticao, agora: Date): string => {
  const rotulo = rotuloRepeticao(rep)
  return rotulo ? `${rotulo} às ${relogioSP(quando).hora}` : quandoPorExtenso(quando, agora)
}

export function textoLembreteCriado(l: Lembrete, agora: Date): string {
  const proximo = l.repeticao.tipo === 'once' ? '' : `\nPróximo: ${quandoPorExtenso(l.quando, agora)}`
  return `⏰ Vou lembrar *${comRepeticao(l.quando, l.repeticao, agora)}*:\n${l.texto}${proximo}${RODAPE_DESFAZER}`
}

export const textoUsoLembrar = (assunto = ''): string =>
  (assunto ? `Faltou dizer quando. Ex.:\n/lembrar ${assunto} amanhã às 9h` : 'Diga o que lembrar e quando:\n/lembrar ligar pro dentista amanhã às 9h') +
  '\n\nTambém vale "sexta às 18h", "dia 15", "daqui a 20 minutos" e "todo dia às 8h".'

export function textoLembretes(proximos: LembreteSalvo[], agora: Date): string {
  if (proximos.length === 0) return `⏰ Nenhum lembrete marcado.\n\n${textoUsoLembrar()}`
  const linhas = proximos.slice(0, 15).map((l) => `• ${l.texto} — ${comRepeticao(new Date(l.quando), l.repeticao, agora)}`)
  const resto = proximos.length > 15 ? `\n_e mais ${proximos.length - 15}_` : ''
  return `⏰ *Seus lembretes*\n\n${linhas.join('\n')}${resto}\n\nPara mudar ou apagar, abra Lembretes no app.`
}
