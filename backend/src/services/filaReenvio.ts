import pool from '../db'
import { formatDateSaoPaulo } from './assetMath'
import type { ClaimKind } from './messageClaim'

/**
 * Fila de reenvio: só entra mensagem cuja não-entrega é certa (a mesma regra
 * que libera a trava em messageClaim.ts). O que fica gravado é *qual* mensagem
 * refazer, nunca o texto: na hora de reenviar, o conteúdo é montado de novo.
 * Quem executa é reenvio.ts, no tick de minuto.
 */

// Espera antes de cada nova tentativa. Reiniciar o WAHA leva um ou dois
// minutos; parear de novo pelo QR code pode levar horas.
export const ESPERAS_MIN = [5, 15, 45, 120] as const
export const MAX_TENTATIVAS = ESPERAS_MIN.length

/** Minutos até a próxima tentativa; null quando já tentou o bastante. */
export function esperaDaTentativa(jaTentadas: number): number | null {
  return ESPERAS_MIN[jaTentadas] ?? null
}

// Resposta de comando fica de fora: a pessoa está na conversa e manda de novo.
// Aviso de pausa também: a Home e a lista de checklists já mostram o aviso. O de
// cota se repete sozinho na próxima contagem.
const SEM_REENVIO: ReadonlySet<ClaimKind> = new Set<ClaimKind>(['command_reply', 'checklist_inactivity', 'quota_alert'])

/** Vale tentar de novo? Número que não existe no WhatsApp continua não existindo. */
export function podeReenviar(kind: ClaimKind, err: any): boolean {
  return !SEM_REENVIO.has(kind) && err?.name !== 'WhatsAppNumberNotFoundError'
}

/** Põe (ou devolve) a mensagem na fila. Nunca lança: quem chama já está tratando um erro. */
export async function agendarReenvio(userId: string, kind: ClaimKind, refKey: string, motivo: string): Promise<void> {
  try {
    // attempts conta as tentativas já feitas pela fila; a espera segue o número dela.
    const [rows]: any = await pool.query(
      'SELECT attempts FROM message_retries WHERE user_id = ? AND kind = ? AND ref_key = ?',
      [userId, kind, refKey],
    )
    const espera = esperaDaTentativa(Number(rows[0]?.attempts ?? 0))
    if (espera === null) return
    await pool.query(
      `INSERT INTO message_retries (user_id, kind, ref_key, next_attempt_at, expires_on, last_error, requeued)
       VALUES (?, ?, ?, NOW() + INTERVAL ? MINUTE, ?, ?, 1)
       ON DUPLICATE KEY UPDATE next_attempt_at = VALUES(next_attempt_at), last_error = VALUES(last_error), requeued = 1`,
      [userId, kind, refKey, espera, formatDateSaoPaulo(new Date()), motivo.slice(0, 255)],
    )
  } catch (err: any) {
    console.error('[reenvio] erro ao pôr mensagem na fila:', err.message)
  }
}

/** Sessão voltou: o que está esperando pode sair já, sem aguardar o intervalo. */
export async function adiantarReenvios(): Promise<void> {
  await pool.query('UPDATE message_retries SET next_attempt_at = NOW() WHERE next_attempt_at > NOW()')
  await pool.query(
    `UPDATE notifications SET next_attempt_at = NOW()
      WHERE status = 'failed' AND next_attempt_at > NOW()`,
  )
}

export async function contarReenviosPendentes(userId?: string): Promise<number> {
  const filtro = userId ? ' AND user_id = ?' : ''
  const params = userId ? [userId] : []
  const [[[fila]], [[lembretes]]]: any = await Promise.all([
    pool.query(`SELECT COUNT(*) AS total FROM message_retries WHERE 1 = 1${filtro}`, params),
    pool.query(
      `SELECT COUNT(*) AS total FROM notifications
        WHERE status = 'failed' AND next_attempt_at IS NOT NULL${filtro}`, params),
  ])
  return Number(fila.total) + Number(lembretes.total)
}
