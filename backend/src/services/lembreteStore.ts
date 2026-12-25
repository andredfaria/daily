import pool from '../db'
import { registrarAtividade } from './activityLog'
import { claimMessage, isDeliveryRuledOut, releaseMessageClaim } from './messageClaim'
import { sendWhatsAppText } from './waha'
import { Lembrete, Recorrencia, agoraSaoPaulo, instanteSaoPaulo, proximaVez, textoDoLembrete } from './lembretes'

/** Lembretes livres: banco e envio. As regras de data ficam em lembretes.ts. */

export const MAX_LEMBRETES = 100

export interface LembreteSalvo extends Lembrete {
  id: string
  origem: 'app' | 'whatsapp'
  /** 'failed': único que não saiu; continua na lista do app para a pessoa saber. */
  situacao: 'active' | 'failed'
}

const CAMPOS = 'id, text, recurrence, day, time_of_day, next_at, status, source'

function ler(r: any): LembreteSalvo {
  return {
    id: r.id,
    texto: r.text,
    recorrencia: r.recurrence as Recorrencia,
    dia: r.day === null ? null : Number(r.day),
    data: agoraSaoPaulo(r.next_at).data,
    hora: r.time_of_day,
    origem: r.source,
    situacao: r.status,
  }
}

export async function listarLembretes(userId: string, comFalhas = false): Promise<LembreteSalvo[]> {
  const [rows]: any = await pool.query(
    `SELECT ${CAMPOS} FROM reminders WHERE user_id = ? AND status IN (${comFalhas ? "'active', 'failed'" : "'active'"})
      ORDER BY next_at, created_at, id`,
    [userId],
  )
  return rows.map(ler)
}

export async function buscarLembrete(userId: string, id: string): Promise<LembreteSalvo | null> {
  const [rows]: any = await pool.query(
    `SELECT ${CAMPOS} FROM reminders WHERE id = ? AND user_id = ? AND status IN ('active', 'failed')`, [id, userId],
  )
  return rows.length ? ler(rows[0]) : null
}

/** Devolve o id, ou null se o usuário já está no limite. `ref` evita duplicar na reentrega do webhook. */
export async function criarLembrete(userId: string, l: Lembrete, ref: string | null = null): Promise<string | null> {
  if (ref) {
    const [ja]: any = await pool.query('SELECT id FROM reminders WHERE user_id = ? AND message_ref = ?', [userId, ref])
    if (ja.length) return ja[0].id
  }
  const [[{ n }]]: any = await pool.query("SELECT COUNT(*) AS n FROM reminders WHERE user_id = ? AND status = 'active'", [userId])
  if (Number(n) >= MAX_LEMBRETES) return null
  const [[{ id }]]: any = await pool.query('SELECT UUID() AS id')
  await pool.query(
    `INSERT INTO reminders (id, user_id, text, recurrence, day, time_of_day, next_at, source, message_ref)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, userId, l.texto, l.recorrencia, l.dia, l.hora, instanteSaoPaulo(l), ref ? 'whatsapp' : 'app', ref],
  )
  return id
}

export async function atualizarLembrete(userId: string, id: string, l: Lembrete): Promise<boolean> {
  const [r]: any = await pool.query(
    `UPDATE reminders SET text = ?, recurrence = ?, day = ?, time_of_day = ?, next_at = ?, status = 'active'
      WHERE id = ? AND user_id = ? AND status IN ('active', 'failed')`,
    [l.texto, l.recorrencia, l.dia, l.hora, instanteSaoPaulo(l), id, userId],
  )
  return r.affectedRows > 0
}

/** Cancelar guarda a linha, para o /desfazer poder voltar atrás. */
export async function cancelarLembrete(userId: string, id: string): Promise<boolean> {
  const [r]: any = await pool.query(
    "UPDATE reminders SET status = 'canceled' WHERE id = ? AND user_id = ? AND status IN ('active', 'failed')", [id, userId],
  )
  return r.affectedRows > 0
}

/** Reativa um cancelado. Único que venceu nesse meio-tempo não volta: sairia na hora, sem sentido. */
export async function reativarLembrete(userId: string, id: string): Promise<boolean> {
  const [rows]: any = await pool.query(
    `SELECT ${CAMPOS} FROM reminders WHERE id = ? AND user_id = ? AND status = 'canceled'`, [id, userId],
  )
  if (!rows.length) return false
  const l = ler(rows[0])
  const agora = agoraSaoPaulo()
  if (l.recorrencia === 'once' && rows[0].next_at <= new Date()) return false
  const data = l.recorrencia === 'once' ? l.data : proximaVez(l.recorrencia, l.dia, l.hora, agora)
  await pool.query("UPDATE reminders SET status = 'active', next_at = ? WHERE id = ?", [instanteSaoPaulo({ data, hora: l.hora }), id])
  return true
}

/** Com o WAHA fora do ar, insiste por este tempo antes de desistir. */
const TENTAR_POR_MIN = 60

let rodando = false

/**
 * Tick de minuto. Pega tudo o que já venceu, então o que ficou para trás com o
 * servidor fora sai atrasado (com aviso) em vez de sumir. Recorrente que perdeu
 * várias vezes sai uma vez só e pula para a próxima data futura.
 *
 * Vai mesmo com os alertas do WhatsApp desligados: o lembrete foi pedido um a um.
 */
export async function enviarLembretes(): Promise<void> {
  // WAHA lento pode passar de um minuto: o tick seguinte espera o próximo.
  if (rodando) return
  rodando = true
  try {
    const agora = new Date()
    const [rows]: any = await pool.query(
      `SELECT r.id, r.user_id, r.text, r.recurrence, r.day, r.time_of_day, r.next_at, r.status, r.source, u.whatsapp_number
         FROM reminders r JOIN users u ON u.id = r.user_id
        WHERE r.status = 'active' AND r.next_at <= ? AND u.is_active = 1 AND u.whatsapp_number IS NOT NULL
        ORDER BY r.next_at LIMIT 200`,
      [agora],
    )
    for (const r of rows) {
      try {
        await enviarUm(r, agora)
      } catch (err: any) {
        console.error(`[lembretes] erro no lembrete ${r.id}:`, err.message)
        void registrarAtividade({ userId: r.user_id, kind: 'erro_tick', status: 'falha', ref: 'lembrete', error: err.message, meta: { reminder_id: r.id } })
      }
    }
  } finally {
    rodando = false
  }
}

async function enviarUm(r: any, agora: Date): Promise<void> {
  const l = ler(r)
  const previsto: Date = r.next_at
  const atraso = Math.floor((agora.getTime() - previsto.getTime()) / 60_000)
  const refKey = `${r.id}:${Math.floor(previsto.getTime() / 60_000)}`
  let falhou = false

  // Trava já tomada = o envio saiu e o servidor caiu antes de avançar a data: só avança.
  if (await claimMessage(r.user_id, 'reminder', refKey)) {
    try {
      const momento = agoraSaoPaulo(agora)
      await sendWhatsAppText(r.whatsapp_number, textoDoLembrete(l.texto, l, atraso, momento.data), { userId: r.user_id, tipo: 'lembrete_livre' })
    } catch (err) {
      // Na dúvida se saiu, não repete (mesma regra das outras mensagens).
      if (isDeliveryRuledOut(err)) {
        await releaseMessageClaim(r.user_id, 'reminder', refKey)
        if (atraso < TENTAR_POR_MIN) throw err
        falhou = true
      }
    }
  }

  // next_at na condição: editado ou cancelado durante o envio, vale o que a pessoa fez.
  if (l.recorrencia === 'once') {
    await pool.query("UPDATE reminders SET status = ? WHERE id = ? AND status = 'active' AND next_at = ?", [falhou ? 'failed' : 'sent', r.id, previsto])
  } else {
    const data = proximaVez(l.recorrencia, l.dia, l.hora, agoraSaoPaulo(agora))
    await pool.query("UPDATE reminders SET next_at = ? WHERE id = ? AND status = 'active' AND next_at = ?", [instanteSaoPaulo({ data, hora: l.hora }), r.id, previsto])
  }
}
