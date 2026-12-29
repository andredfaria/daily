import { Request, Response, NextFunction } from 'express'
import { rotaNormalizada } from '../services/activityLog'
import { log } from '../services/logger'

/** Uma linha por requisição, depois da resposta: rota sem ids, status, duração e usuário. */
export function requestLogMiddleware(req: Request, res: Response, next: NextFunction) {
  const inicio = process.hrtime.bigint()
  res.on('finish', () => {
    // O healthcheck do container bate a cada 10s e só interessa quando falha.
    if (req.path === '/api/health' && res.statusCode < 400) return
    const ms = Math.round(Number(process.hrtime.bigint() - inicio) / 1e6)
    const rota = rotaNormalizada(req.baseUrl, req.route?.path, req.path)
    const campos = { metodo: req.method, rota, status: res.statusCode, ms, userId: req.userId ?? null }
    const texto = `[req] ${req.method} ${rota} ${res.statusCode} ${ms}ms`
    if (res.statusCode >= 500) log.error(texto, campos)
    else if (res.statusCode >= 400) log.warn(texto, campos)
    else log.info(texto, campos)
  })
  next()
}
