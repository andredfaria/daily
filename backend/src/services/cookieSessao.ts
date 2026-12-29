import type { Request, Response } from 'express'
import { SESSAO_DIAS_SEM_USO } from './sessionToken'

/** Cookie com o token da sessão. HttpOnly: nenhum script da página consegue ler. */
export const COOKIE_SESSAO = 'rotina_sessao'

export function lerCookie(cabecalho: string | undefined, nome: string): string | null {
  for (const parte of (cabecalho ?? '').split(';')) {
    const i = parte.indexOf('=')
    if (i > 0 && parte.slice(0, i).trim() === nome) return parte.slice(i + 1).trim() || null
  }
  return null
}

/**
 * Secure só quando o navegador chegou por HTTPS, que o proxy informa em
 * X-Forwarded-Proto. Sem o cabeçalho, produção conta como HTTPS.
 */
export function chegouPorHttps(proto: string | undefined, producao: boolean): boolean {
  if (proto) return proto.split(',')[0].trim().toLowerCase() === 'https'
  return producao
}

/**
 * O cookie vai sozinho em qualquer pedido ao domínio, então ele não prova que o
 * pedido saiu do app. SameSite=Strict já barra outros sites; para um vizinho do
 * mesmo domínio, vale o cabeçalho: página de outra origem não consegue mandar
 * X-Rotina sem o CORS deixar.
 */
export function pedidoDoApp(metodo: string, cabecalhos: Record<string, unknown>): boolean {
  return metodo === 'GET' || metodo === 'HEAD' || !!cabecalhos['x-rotina'] || !!cabecalhos.authorization
}

const atributos = (req: Request) => ({
  httpOnly: true,
  sameSite: 'strict' as const,
  secure: chegouPorHttps(req.headers['x-forwarded-proto'] as string | undefined, process.env.NODE_ENV === 'production'),
  path: '/api',
})

/** Grava (ou renova) o cookie com o mesmo prazo da sessão no banco. */
export function gravarCookieSessao(req: Request, res: Response, token: string): void {
  res.cookie(COOKIE_SESSAO, token, { ...atributos(req), maxAge: SESSAO_DIAS_SEM_USO * 24 * 60 * 60 * 1000 })
}

export function apagarCookieSessao(req: Request, res: Response): void {
  res.clearCookie(COOKIE_SESSAO, atributos(req))
}
