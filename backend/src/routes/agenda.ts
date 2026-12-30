import { Router, Request, Response } from 'express'
import pool from '../db'
import { formatDateSaoPaulo } from '../services/assetMath'
import { COM_DONO, contaVisivel, nomeDaConta } from '../services/contaVisivel'
import { hashTokenSessao } from '../services/sessionToken'
import { gerarTokenAgenda, montarAgenda, tokenDoArquivo } from '../services/agendaIcs'
import { somarDias } from '../services/datas'

/**
 * Agenda de vencimentos por link (ICS). Duas partes, como no atalho do iPhone:
 * - `agendaRouter` (/api/agenda, antes do authMiddleware): o arquivo que o
 *   Google Agenda ou o iPhone busca. O token vai na URL porque aplicativo de
 *   agenda não manda cabeçalho; ele só lê vencimentos e não abre o resto da API.
 * - `agendaConfigRouter` (/api/integracoes/agenda, com sessão): gera, ajusta e
 *   revoga. O link só aparece na criação; o banco guarda o hash.
 */

/** Conta vencida e em aberto continua na agenda por este prazo. */
const DIAS_ATRASADAS = 30
const DIAS_A_FRENTE = 366

export const agendaRouter = Router()

agendaRouter.get('/:arquivo', async (req: Request, res: Response) => {
  try {
    const token = tokenDoArquivo(req.params.arquivo)
    if (!token) return res.status(404).end()
    const [feeds]: any = await pool.query(
      `SELECT f.user_id, f.show_amount FROM calendar_feeds f JOIN users u ON u.id = f.user_id
        WHERE f.token_hash = ? AND u.is_active = 1`,
      [hashTokenSessao(token)],
    )
    if (!feeds.length) return res.status(404).end()
    const { user_id: userId, show_amount: mostrarValor } = feeds[0]

    const hoje = formatDateSaoPaulo(new Date())
    const [rows]: any = await pool.query(
      `SELECT o.id, ${nomeDaConta()} AS name, DATE_FORMAT(o.due_date, '%Y-%m-%d') AS due_date, o.amount,
              (b.is_fixed = 0 AND o.amount_is_actual = 0) AS estimado
         FROM bill_occurrences o JOIN bills b ON b.id = o.bill_id ${COM_DONO}
        WHERE ${contaVisivel()} AND b.is_active = 1 AND o.paid_at IS NULL AND o.due_date BETWEEN ? AND ?
        ORDER BY o.due_date, b.name`,
      [userId, userId, userId, somarDias(hoje, -DIAS_ATRASADAS), somarDias(hoje, DIAS_A_FRENTE)],
    )
    void pool.query('UPDATE calendar_feeds SET last_used_at = NOW() WHERE user_id = ?', [userId]).catch(() => {})

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8')
    res.setHeader('Cache-Control', 'private, no-store')
    res.send(montarAgenda(
      rows.map((r: any) => ({
        id: r.id, nome: r.name, vencimento: r.due_date, valor: Number(r.amount) || 0, estimado: Number(r.estimado) === 1,
      })),
      !!Number(mostrarValor),
    ))
  } catch (err) {
    console.error('[agenda] erro ao montar o arquivo:', err)
    res.status(500).end()
  }
})

export const agendaConfigRouter = Router()

async function situacao(userId: string) {
  const [rows]: any = await pool.query(
    'SELECT show_amount, created_at, last_used_at FROM calendar_feeds WHERE user_id = ?', [userId],
  )
  return rows.length ? { ...rows[0], show_amount: !!Number(rows[0].show_amount) } : null
}

// GET /api/integracoes/agenda → { feed: {...} | null }
agendaConfigRouter.get('/', async (req: Request, res: Response) => {
  try {
    res.json({ feed: await situacao(req.userId!) })
  } catch (err) {
    console.error('[agenda] GET /', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// POST /api/integracoes/agenda → { path, feed }. Gera outro link e derruba o anterior.
agendaConfigRouter.post('/', async (req: Request, res: Response) => {
  try {
    const token = gerarTokenAgenda()
    await pool.query(
      `INSERT INTO calendar_feeds (user_id, token_hash) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE token_hash = VALUES(token_hash), created_at = NOW(), last_used_at = NULL`,
      [req.userId, hashTokenSessao(token)],
    )
    res.status(201).json({ path: `/api/agenda/${token}.ics`, feed: await situacao(req.userId!) })
  } catch (err) {
    console.error('[agenda] POST /', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// PATCH /api/integracoes/agenda — { show_amount: boolean }; o link continua o mesmo
agendaConfigRouter.patch('/', async (req: Request, res: Response) => {
  try {
    if (typeof req.body?.show_amount !== 'boolean') return res.status(400).json({ error: 'show_amount deve ser verdadeiro ou falso' })
    await pool.query('UPDATE calendar_feeds SET show_amount = ? WHERE user_id = ?', [req.body.show_amount ? 1 : 0, req.userId])
    const feed = await situacao(req.userId!)
    if (!feed) return res.status(404).json({ error: 'Nenhum link de agenda ativo' })
    res.json({ feed })
  } catch (err) {
    console.error('[agenda] PATCH /', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// DELETE /api/integracoes/agenda — o link para de funcionar na hora
agendaConfigRouter.delete('/', async (req: Request, res: Response) => {
  try {
    await pool.query('DELETE FROM calendar_feeds WHERE user_id = ?', [req.userId])
    res.status(204).end()
  } catch (err) {
    console.error('[agenda] DELETE /', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})
