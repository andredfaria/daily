import pool from '../db'

/** Variantes do número com e sem o 9º dígito (55 + DDD + 8 ou 9 dígitos). */
export function variantes(numero: string): string[] {
  const d = (numero || '').replace(/\D/g, '')
  if (!d) return []
  const out = [d]
  if (d.startsWith('55')) {
    if (d.length === 12) out.push(`${d.slice(0, 4)}9${d.slice(4)}`)
    else if (d.length === 13 && d[4] === '9') out.push(`${d.slice(0, 4)}${d.slice(5)}`)
  }
  return out
}

export function ehNumeroAdmin(numero: string, adminEnv: string | undefined): boolean {
  if (!adminEnv) return false
  const admin = variantes(adminEnv)
  if (!admin.length) return false
  return variantes(numero).some(v => admin.includes(v))
}

/**
 * Em requisição, admin é só a coluna users.is_admin. O número do WhatsApp é editável
 * sem verificação em PATCH /users/me, então nunca decide acesso aqui; o fallback
 * ADMIN_WHATSAPP só vale no login por OTP (número provado), em routes/auth.ts.
 */
export function decidirAcessoAdmin(user: { is_admin: number | boolean } | null): boolean {
  return !!user && !!user.is_admin
}

/**
 * Por que o admin não pode apagar este usuário, ou null se pode. Nunca a si
 * mesmo (perderia o acesso no meio do clique) nem outro admin: tire o
 * is_admin antes, de propósito, no banco.
 */
export function motivoParaNaoApagar(
  alvo: { id: string; is_admin: number | boolean } | null,
  euId: string,
): { status: number; erro: string } | null {
  if (!alvo) return { status: 404, erro: 'Usuário não encontrado' }
  if (alvo.id === euId) return { status: 400, erro: 'Você não pode apagar a própria conta por aqui' }
  if (alvo.is_admin) return { status: 400, erro: 'Não é possível apagar outro administrador' }
  return null
}

const TTL_MS = 60_000
const cache = new Map<string, { valor: boolean; expira: number }>()

export async function usuarioEhAdmin(userId: string): Promise<boolean> {
  const agora = Date.now()
  const hit = cache.get(userId)
  if (hit && hit.expira > agora) return hit.valor
  const [rows]: any = await pool.query(
    'SELECT is_admin FROM users WHERE id = ? LIMIT 1',
    [userId],
  )
  const valor = decidirAcessoAdmin(rows[0] ?? null)
  cache.set(userId, { valor, expira: agora + TTL_MS })
  return valor
}

export const MAX_APAGAR_LOTE = 200

/**
 * Lê a lista de ids da exclusão em lote: só strings não vazias, sem repetir,
 * no máximo MAX_APAGAR_LOTE. Devolve null quando o corpo não serve.
 */
export function lerIdsDoLote(corpo: unknown): string[] | null {
  const ids = (corpo as any)?.ids
  if (!Array.isArray(ids)) return null
  const limpos = [...new Set(ids.filter((v): v is string => typeof v === 'string').map(v => v.trim()).filter(Boolean))]
  if (!limpos.length || limpos.length > MAX_APAGAR_LOTE) return null
  return limpos
}
