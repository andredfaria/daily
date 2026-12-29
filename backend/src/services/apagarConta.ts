import type { PoolConnection } from 'mysql2/promise'
import pool from '../db'
import { registrarAtividade } from './activityLog'
import { variantes } from './adminAccess'
import { ErroHttp } from './erroPublico'
import { sairNaTransacao } from './grupoStore'

/**
 * Apaga o usuário dentro da transação aberta em `conn`. Tudo o que é dele sai
 * pelo ON DELETE CASCADE; activity_log (SET NULL) e otp_codes (por telefone)
 * vão à mão.
 */
export async function apagarNaTransacao(conn: PoolConnection, alvo: { id: string; whatsapp_number: string | null }): Promise<void> {
  await sairNaTransacao(conn, alvo.id)
  await conn.query('DELETE FROM activity_log WHERE user_id = ?', [alvo.id])
  const numeros = variantes(alvo.whatsapp_number ?? '')
  if (numeros.length) await conn.query('DELETE FROM otp_codes WHERE phone_number IN (?)', [numeros])
  await conn.query('DELETE FROM users WHERE id = ?', [alvo.id])
}

/** A própria pessoa apaga a conta pelo app. Não há como desfazer. */
export async function apagarPropriaConta(userId: string): Promise<void> {
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const [[eu]]: any = await conn.query('SELECT id, whatsapp_number, is_admin FROM users WHERE id = ? FOR UPDATE', [userId])
    if (!eu) throw new ErroHttp(404, 'Usuário não encontrado')
    if (eu.is_admin) throw new ErroHttp(409, 'Conta de administrador não pode ser apagada pelo app')
    await apagarNaTransacao(conn, eu)
    await conn.commit()
  } catch (err) {
    await conn.rollback().catch(() => {})
    throw err
  } finally {
    conn.release()
  }
  // Sem nome nem número: quem apagou a conta pediu para sair do banco.
  void registrarAtividade({ userId: null, kind: 'conta_apagada' })
}
