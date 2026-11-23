import crypto from 'crypto'

// O WAHA assina o corpo cru da requisição com HMAC-SHA512 em hex e manda o
// resultado em `X-Webhook-Hmac`, com o algoritmo em `X-Webhook-Hmac-Algorithm`.
// A versão anterior calculava SHA-256 sobre JSON.stringify(req.body): com a
// chave configurada, todo evento era recusado com 401.
const ALGORITMOS = new Set(['sha512', 'sha256'])

/** Confere a assinatura do WAHA contra os bytes exatos que chegaram. */
export function assinaturaValida(
  corpoCru: Buffer | undefined,
  hmacRecebido: string | undefined,
  algoritmoRecebido: string | undefined,
  chave: string,
): boolean {
  if (!corpoCru || !hmacRecebido || !chave) return false
  const algoritmo = (algoritmoRecebido || 'sha512').toLowerCase()
  if (!ALGORITMOS.has(algoritmo)) return false

  const esperado = Buffer.from(crypto.createHmac(algoritmo, chave).update(corpoCru).digest('hex'))
  const recebido = Buffer.from(hmacRecebido.trim().toLowerCase())
  return esperado.length === recebido.length && crypto.timingSafeEqual(esperado, recebido)
}
