import axios from 'axios'
import pool from '../db'
import { registrarAtividade } from './activityLog'
import { adiantarReenvios } from './filaReenvio'
import { wahaClient } from './waha'

/**
 * Vigia a sessão do WhatsApp a cada minuto. Com ela fora do ar nada sai — nem
 * o aviso de que está fora —, então o estado fica no banco para as telas
 * mostrarem desde quando, e um canal alternativo (ALERTA_WEBHOOK_URL) avisa o
 * administrador.
 */

export type ValorSessao = 'conectado' | 'desconectado'

export interface EstadoSessao {
  connected: boolean
  /** Status cru do WAHA (WORKING, SCAN_QR_CODE, ...) ou INDISPONIVEL. */
  status: string
  /** Desde quando está assim (ISO). */
  since: string | null
  checked_at: string | null
}

const CHAVE = 'waha_session'
// Reinício do WAHA derruba a sessão por um ou dois minutos; avisar antes disso
// seria alarme falso a cada atualização.
export const MINUTOS_PARA_AVISAR = 5

export function valorDaSessao(status: string): ValorSessao {
  return status === 'WORKING' ? 'conectado' : 'desconectado'
}

/** Avisa quando voltou, ou quando está fora há tempo suficiente — uma vez por mudança. */
export function deveAvisar(
  valor: ValorSessao,
  ultimoAvisado: string | null,
  minutosNesseEstado: number,
): boolean {
  if (valor === (ultimoAvisado ?? 'conectado')) return false
  return valor === 'conectado' || minutosNesseEstado >= MINUTOS_PARA_AVISAR
}

export function textoAviso(valor: ValorSessao, status: string): string {
  return valor === 'conectado'
    ? '✅ Rotina: o WhatsApp voltou a ficar conectado. As mensagens em espera estão saindo.'
    : `🔴 Rotina: o WhatsApp está desconectado (${status}). Lembretes e enquetes não estão saindo.`
}

async function consultarStatus(): Promise<string> {
  try {
    const session = process.env.WAHA_SESSION || 'default'
    const { data } = await wahaClient().get(`/api/sessions/${session}`)
    return String(data?.status ?? 'DESCONHECIDO')
  } catch {
    return 'INDISPONIVEL'
  }
}

// Slack lê `text`, Discord lê `content`; mandar os dois atende ambos.
async function avisarCanalAlternativo(texto: string): Promise<void> {
  const url = (process.env.ALERTA_WEBHOOK_URL ?? '').trim()
  if (!url) return
  try {
    await axios.post(url, { text: texto, content: texto }, { timeout: 10000 })
  } catch (err: any) {
    console.error('[wahaMonitor] canal alternativo não recebeu o aviso:', err.code ?? err.message)
  }
}

export async function verificarSessaoWaha(): Promise<EstadoSessao> {
  const status = await consultarStatus()
  const valor = valorDaSessao(status)

  // changed_at vem antes de value: o MySQL aplica as atribuições em ordem e
  // precisa comparar com o valor antigo.
  await pool.query(
    `INSERT INTO system_state (state_key, value, detail) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE
       changed_at = IF(value = VALUES(value), changed_at, NOW()),
       value = VALUES(value), detail = VALUES(detail), checked_at = NOW()`,
    [CHAVE, valor, status.slice(0, 120)],
  )
  const [[linha]]: any = await pool.query(
    `SELECT value, detail, changed_at, checked_at, notified_value,
            TIMESTAMPDIFF(MINUTE, changed_at, NOW()) AS minutos
       FROM system_state WHERE state_key = ?`,
    [CHAVE],
  )

  if (deveAvisar(valor, linha.notified_value, Number(linha.minutos))) {
    // Só uma instância muda a linha, e só ela avisa.
    const [mudou]: any = await pool.query(
      'UPDATE system_state SET notified_value = ? WHERE state_key = ? AND NOT (notified_value <=> ?)',
      [valor, CHAVE, valor],
    )
    if (mudou.affectedRows === 1) {
      console.warn(`[wahaMonitor] sessão ${valor} (${status})`)
      void registrarAtividade({
        kind: 'sessao_waha', status: valor === 'conectado' ? 'ok' : 'falha', ref: status,
        error: valor === 'conectado' ? null : `sessão do WhatsApp fora do ar (${status})`,
      })
      await avisarCanalAlternativo(textoAviso(valor, status))
      if (valor === 'conectado') await adiantarReenvios()
    }
  }
  return paraEstado(linha)
}

function paraEstado(linha: any): EstadoSessao {
  const iso = (v: any): string | null => (v instanceof Date ? v.toISOString() : v ?? null)
  return {
    connected: linha.value === 'conectado',
    status: linha.detail,
    since: iso(linha.changed_at),
    checked_at: iso(linha.checked_at),
  }
}

/** Último estado gravado, sem consultar o WAHA. */
export async function estadoGravado(): Promise<EstadoSessao | null> {
  const [rows]: any = await pool.query(
    'SELECT value, detail, changed_at, checked_at FROM system_state WHERE state_key = ?', [CHAVE])
  return rows.length ? paraEstado(rows[0]) : null
}
