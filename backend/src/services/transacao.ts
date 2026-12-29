import type { PoolConnection } from 'mysql2/promise'
import pool from '../db'

/** Roda `fn` numa transação: confirma no fim, desfaz se lançar. */
export async function emTransacao<T>(fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const resultado = await fn(conn)
    await conn.commit()
    return resultado
  } catch (err) {
    await conn.rollback().catch(() => {})
    throw err
  } finally {
    conn.release()
  }
}
