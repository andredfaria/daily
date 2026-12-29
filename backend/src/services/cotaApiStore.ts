import pool from '../db'
import { formatDateSaoPaulo } from './assetMath'
import { drenarContagem, limiteMensal, nivelAtingido, textoAlertaCota, Provedor } from './cotaApi'
import { claimMessage, releaseMessageClaimIfUndelivered } from './messageClaim'
import { sendWhatsAppText } from './waha'

export interface UsoDeApi {
  provedor: string
  requisicoes: number
  limite: number | null
  pct: number | null
}

const mesAtual = (): string => formatDateSaoPaulo(new Date()).slice(0, 7)

/** Soma ao banco o que os clientes de cotação contaram e avisa os admins em 80% e 100%. */
export async function gravarUsoDeApi(): Promise<void> {
  const itens = drenarContagem()
  if (itens.length === 0) return
  const mes = mesAtual()
  for (const { provedor, requisicoes } of itens) {
    await pool.query(
      `INSERT INTO api_usage (provider, month, requests) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE requests = requests + VALUES(requests)`,
      [provedor, mes, requisicoes],
    )
    const [[{ requests }]]: any = await pool.query(
      'SELECT requests FROM api_usage WHERE provider = ? AND month = ?', [provedor, mes])
    await avisarSePreciso(provedor, Number(requests), mes)
  }
}

async function avisarSePreciso(provedor: Provedor, usado: number, mes: string): Promise<void> {
  const limite = limiteMensal(provedor)
  const nivel = nivelAtingido(usado, limite)
  if (nivel === null || limite === null) return

  const [admins]: any = await pool.query(
    'SELECT id, whatsapp_number FROM users WHERE is_admin = 1 AND is_active = 1 AND whatsapp_number IS NOT NULL')
  for (const admin of admins) {
    // Uma vez por mês em cada nível.
    const refKey = `${mes}:${provedor}:${nivel}`
    if (!await claimMessage(admin.id, 'quota_alert', refKey)) continue
    try {
      await sendWhatsAppText(admin.whatsapp_number, textoAlertaCota(provedor, usado, limite, nivel), {
        userId: admin.id, tipo: 'alerta_cota',
      })
    } catch (err: any) {
      await releaseMessageClaimIfUndelivered(admin.id, 'quota_alert', refKey, err)
      console.error('[cotaApi] erro ao avisar admin:', err.message)
    }
  }
}

export async function usoDoMes(): Promise<UsoDeApi[]> {
  const [rows]: any = await pool.query(
    'SELECT provider, requests FROM api_usage WHERE month = ? ORDER BY provider', [mesAtual()])
  return rows.map((r: any) => {
    const limite = limiteMensal(r.provider)
    const requisicoes = Number(r.requests)
    return { provedor: r.provider, requisicoes, limite, pct: limite ? Math.round((requisicoes / limite) * 1000) / 10 : null }
  })
}
