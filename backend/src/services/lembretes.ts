import pool from '../db'
import { registrarAtividade } from './activityLog'
import { ddmm, relogioSP } from './datas'
import { Lembrete, MAX_TEXTO_LEMBRETE, MotivoLembrete, Repeticao, proximoDisparo, quandoPorExtenso, rotuloRepeticao } from './lembreteTexto'
import { claimMessage, isDeliveryRuledOut, releaseMessageClaimIfUndelivered } from './messageClaim'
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
  /** Único que não pôde ser entregue: continua na lista do app para a pessoa saber. */
  falhou: boolean
  enviadoEm: string | null
}

/** Teto por usuário: cada lembrete recorrente é um envio por dia, para sempre. */
export const MAX_LEMBRETES_ATIVOS = 100

const COLUNAS = 'id, user_id, text, recurrence, day, week_days, next_at, status, last_sent_at'
const TODOS = [0, 1, 2, 3, 4, 5, 6]
const UTEIS = [1, 2, 3, 4, 5]

/**
 * A tabela tem 'daily' e 'weekdays' à parte e guarda em `day` o dia da semana ou
 * do mês; `week_days` só existe no semanal de mais de um dia.
 */
export function repeticaoDaLinha(r: { recurrence: string; day: number | null; week_days: unknown }): Repeticao {
  switch (r.recurrence) {
    case 'daily': return { tipo: 'weekly', dias: TODOS }
    case 'weekdays': return { tipo: 'weekly', dias: UTEIS }
    case 'weekly': return { tipo: 'weekly', dias: normalizarDias(r.week_days as any) ?? [Number(r.day)] }
    case 'monthly': return { tipo: 'monthly', dia: Number(r.day) }
    default: return { tipo: 'once' }
  }
}

/** [recurrence, day, week_days] */
export function colunasDaRepeticao(rep: Repeticao): [string, number | null, string | null] {
  if (rep.tipo === 'once') return ['once', null, null]
  if (rep.tipo === 'monthly') return ['monthly', rep.dia, null]
  const dias = [...new Set(rep.dias)].sort((a, b) => a - b)
  if (dias.length === 7) return ['daily', null, null]
  if (dias.join() === UTEIS.join()) return ['weekdays', null, null]
  return ['weekly', dias[0], dias.length > 1 ? JSON.stringify(dias) : null]
}

function daLinha(r: any): LembreteSalvo {
  const quando = new Date(r.next_at)
  const repeticao = repeticaoDaLinha(r)
  return {
    id: r.id,
    texto: r.text,
    quando: quando.toISOString(),
    ...relogioSP(quando),
    repeticao,
    rotulo: rotuloRepeticao(repeticao),
    ativo: r.status === 'active',
    falhou: r.status === 'failed',
    enviadoEm: r.last_sent_at ? new Date(r.last_sent_at).toISOString() : null,
  }
}

/** Os que ainda vão sair. A ordem é a do número no /lembretes e no /cancelar. */
export async function lembretesAtivos(userId: string): Promise<LembreteSalvo[]> {
  const [rows]: any = await pool.query(
    `SELECT ${COLUNAS} FROM reminders WHERE user_id = ? AND status = 'active' ORDER BY next_at, created_at, id`, [userId])
  return rows.map(daLinha)
}

/** Os que ainda vão sair e, à parte, os últimos que já saíram (ou não puderam ser entregues). */
export async function listarLembretes(userId: string): Promise<{ proximos: LembreteSalvo[]; enviados: LembreteSalvo[] }> {
  const [proximos, [enviados]]: any = await Promise.all([
    lembretesAtivos(userId),
    pool.query(
      `SELECT ${COLUNAS} FROM reminders WHERE user_id = ? AND status IN ('sent', 'failed') ORDER BY next_at DESC LIMIT 10`, [userId]),
  ])
  return { proximos, enviados: enviados.map(daLinha) }
}

export async function contarLembretesAtivos(userId: string): Promise<number> {
  const [[{ total }]]: any = await pool.query("SELECT COUNT(*) AS total FROM reminders WHERE user_id = ? AND status = 'active'", [userId])
  return Number(total)
}

/** Devolve o id. `messageRef` faz a reentrega do webhook achar o mesmo lembrete em vez de criar outro. */
export async function criarLembrete(userId: string, l: Lembrete, messageRef: string | null = null): Promise<string> {
  const [[{ novo }]]: any = await pool.query('SELECT UUID() AS novo')
  await pool.query(
    `INSERT INTO reminders (id, user_id, text, recurrence, day, week_days, time_of_day, next_at, source, message_ref)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE id = id`,
    [novo, userId, l.texto, ...colunasDaRepeticao(l.repeticao), relogioSP(l.quando).hora, l.quando, messageRef ? 'whatsapp' : 'app', messageRef],
  )
  if (!messageRef) return novo
  const [[{ id }]]: any = await pool.query('SELECT id FROM reminders WHERE user_id = ? AND message_ref = ?', [userId, messageRef])
  return id
}

/** Editar reativa: mudar a data de um que já saiu é marcar de novo. */
export async function editarLembrete(userId: string, id: string, l: Lembrete): Promise<boolean> {
  const [r]: any = await pool.query(
    `UPDATE reminders SET text = ?, recurrence = ?, day = ?, week_days = ?, time_of_day = ?, next_at = ?, status = 'active'
      WHERE id = ? AND user_id = ? AND status <> 'canceled'`,
    [l.texto, ...colunasDaRepeticao(l.repeticao), relogioSP(l.quando).hora, l.quando, id, userId],
  )
  return r.affectedRows > 0
}

/** Cancelar guarda a linha, para o /desfazer poder voltar atrás. */
export async function cancelarLembrete(userId: string, id: string): Promise<boolean> {
  const [r]: any = await pool.query(
    "UPDATE reminders SET status = 'canceled' WHERE id = ? AND user_id = ? AND status <> 'canceled'", [id, userId])
  return r.affectedRows > 0
}

/** Reativa um cancelado. Único que venceu nesse meio-tempo não volta: sairia na hora, sem sentido. */
export async function reativarLembrete(userId: string, id: string): Promise<boolean> {
  const [[r]]: any = await pool.query(`SELECT ${COLUNAS} FROM reminders WHERE id = ? AND user_id = ? AND status = 'canceled'`, [id, userId])
  if (!r) return false
  const agora = new Date()
  const quando = new Date(r.next_at)
  const repeticao = repeticaoDaLinha(r)
  if (repeticao.tipo === 'once' && quando <= agora) return false
  const proximo = repeticao.tipo === 'once' || quando > agora ? quando : proximoDisparo(repeticao, relogioSP(quando).hora, agora)
  await pool.query("UPDATE reminders SET status = 'active', next_at = ? WHERE id = ?", [proximo, id])
  return true
}

/** Passado disso, a mensagem diz a hora em que deveria ter saído. */
const ATRASO_AVISADO_MS = 10 * 60_000

export function textoDoLembrete(texto: string, previsto: Date, agora: Date): string {
  if (agora.getTime() - previsto.getTime() < ATRASO_AVISADO_MS) return `⏰ *Lembrete*\n${texto}`
  const { data, hora } = relogioSP(previsto)
  const dia = data === relogioSP(agora).data ? 'hoje' : ddmm(data)
  return `⏰ *Lembrete*\n${texto}\n\n_Atrasado: era para ${dia} às ${hora}._`
}

/**
 * Envia o lembrete de um horário. A chave é `id:minuto` porque o recorrente
 * manda o mesmo lembrete várias vezes. Também é o que a fila de reenvio chama.
 * Vai mesmo com os avisos do WhatsApp desligados: o lembrete foi pedido um a um.
 */
export async function enviarLembrete(userId: string, refKey: string): Promise<void> {
  const [id, minuto] = refKey.split(':')
  const [[r]]: any = await pool.query(
    `SELECT l.text, l.recurrence, l.next_at, l.status, u.whatsapp_number FROM reminders l JOIN users u ON u.id = l.user_id
      WHERE l.id = ? AND l.user_id = ? AND l.status <> 'canceled' AND u.is_active = 1`,
    [id, userId],
  )
  const era = new Date(Number(minuto) * 60_000)
  // Único remarcado enquanto esperava na fila: vale o horário novo.
  const remarcado = r?.recurrence === 'once' && Math.floor(new Date(r.next_at).getTime() / 60_000) !== Number(minuto)
  if (!r?.whatsapp_number || remarcado) {
    void registrarAtividade({ userId, kind: 'msg_enviada', status: 'ignorado', ref: 'lembrete_livre', error: 'cancelado ou remarcado' })
    return
  }
  if (!await claimMessage(userId, 'reminder', refKey)) {
    void registrarAtividade({ userId, kind: 'msg_enviada', status: 'ignorado', ref: 'lembrete_livre', error: 'trava já tomada' })
    return
  }

  // next_at na condição: editado durante o envio, vale o que a pessoa fez.
  const situacao = (de: string, para: string) => pool.query(
    "UPDATE reminders SET status = ? WHERE id = ? AND status = ? AND recurrence = 'once' AND next_at = ?", [para, id, de, r.next_at])
  try {
    await sendWhatsAppText(r.whatsapp_number, textoDoLembrete(r.text, era, new Date()), { userId, tipo: 'lembrete_livre', privado: true })
  } catch (err) {
    if (isDeliveryRuledOut(err)) await situacao('sent', 'failed')
    await releaseMessageClaimIfUndelivered(userId, 'reminder', refKey, err)
    throw err
  }
  await situacao('failed', 'sent')
}

/** Manda o que venceu e já deixa marcada a próxima vez. Roda no tick de minuto. */
export async function enviarLembretesVencidos(): Promise<number> {
  const agora = new Date()
  const [rows]: any = await pool.query(
    `SELECT ${COLUNAS.split(', ').map((c) => `r.${c}`).join(', ')} FROM reminders r JOIN users u ON u.id = r.user_id
      WHERE r.status = 'active' AND r.next_at <= ? AND u.is_active = 1 AND u.whatsapp_number IS NOT NULL
      ORDER BY r.next_at LIMIT 200`,
    [agora],
  )
  let enviados = 0
  for (const r of rows) {
    const quando = new Date(r.next_at)
    const repeticao = repeticaoDaLinha(r)
    // Depois de uma queda sai um aviso só, não um por dia perdido.
    const proximo = repeticao.tipo === 'once' ? null : proximoDisparo(repeticao, relogioSP(quando).hora, agora)
    // Anda antes de enviar: a falha certa vai para a fila de reenvio, e este
    // UPDATE decide qual instância fica com o envio.
    const [pego]: any = await pool.query(
      "UPDATE reminders SET next_at = ?, status = ?, last_sent_at = ? WHERE id = ? AND status = 'active' AND next_at = ?",
      [proximo ?? quando, proximo ? 'active' : 'sent', agora, r.id, r.next_at],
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
  const proximo = l.repeticao.tipo === 'once' ? '' : `\nPrimeira vez: ${quandoPorExtenso(l.quando, agora)}`
  return `⏰ Vou lembrar você: *${l.texto}*\n📅 ${comRepeticao(l.quando, l.repeticao, agora)}${proximo}${RODAPE_DESFAZER}`
}

export const textoUsoLembrar = (assunto = ''): string =>
  (assunto ? `Faltou dizer quando. Ex.:\n/lembrar ${assunto} amanhã às 9h` : 'Diga o que lembrar e quando:\n/lembrar ligar pro dentista amanhã às 9h') +
  '\n\nTambém vale "sexta às 18h", "dia 15", "em 20 minutos" e "todo dia às 8h".'

export function textoErroLembrete(motivo: MotivoLembrete, assunto: string): string {
  switch (motivo) {
    case 'sem_hora': return `Hoje a que horas? Ex.:\n/lembrar ${assunto || 'comprar pão'} hoje às 18h`
    case 'passado': return 'Esse horário já passou. Mande de novo com um que ainda vai chegar.'
    case 'data_invalida': return 'Essa data não existe. Confira o dia e o mês.'
    case 'longo': return `O texto pode ter até ${MAX_TEXTO_LEMBRETE} caracteres. Para guardar algo maior, use /nota.`
    case 'intervalo':
      return 'Ainda não sei repetir "a cada X horas". Crie um lembrete por horário, por exemplo:\n/lembrar todo dia 8h remédio\n/lembrar todo dia 20h remédio'
    default: return textoUsoLembrar(assunto)
  }
}

/** Todos, sem corte: o número da lista é o que o /cancelar aceita. */
export function textoLembretes(proximos: LembreteSalvo[], agora: Date): string {
  if (proximos.length === 0) return `⏰ Nenhum lembrete marcado.\n\n${textoUsoLembrar()}`
  const linhas = proximos.map((l, i) => `${i + 1}. ${l.texto} — ${comRepeticao(new Date(l.quando), l.repeticao, agora)}`)
  return `⏰ *Seus lembretes*\n\n${linhas.join('\n')}\n\nPara cancelar, mande o número ou o nome: /cancelar 1`
}
