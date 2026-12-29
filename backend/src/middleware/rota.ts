import { NextFunction, Request, RequestHandler, Response } from 'express'

/**
 * Envolve uma rota async: o erro segue para o handler do app, que registra e
 * responde (ErroHttp com a própria mensagem, o resto com 500 genérico).
 */
export const rota = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next) }
