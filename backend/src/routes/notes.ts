import { Router, Request, Response } from 'express'
import pool from '../db'
import { formatDateSaoPaulo } from '../services/assetMath'
import { criarNota } from '../services/diario'
import { termoParaLike, validarNota } from '../services/notas'

/** Notas (/api/notes), as do /nota e as escritas no app. O Diário (/api/diario) mostra as mesmas, por dia. */
const router = Router()

const POR_PAGINA = 30
const CAMPOS = 'id, text, source, created_at, updated_at'

// GET /api/notes?q=dentista&offset=0 — mais recentes primeiro
router.get('/', async (req: Request, res: Response) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : ''
    const offset = Math.max(parseInt(String(req.query.offset), 10) || 0, 0)
    // Uma linha a mais só para saber se há próxima página.
    const [rows]: any = await pool.query(
      `SELECT ${CAMPOS} FROM notes WHERE user_id = ? ${q ? 'AND text LIKE ?' : ''}
        ORDER BY created_at DESC, id LIMIT ? OFFSET ?`,
      [req.userId, ...(q ? [termoParaLike(q)] : []), POR_PAGINA + 1, offset],
    )
    res.json({ notes: rows.slice(0, POR_PAGINA), hasMore: rows.length > POR_PAGINA })
  } catch (err) {
    console.error('[notes] GET /', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

async function buscarNota(id: string, userId: string) {
  const [rows]: any = await pool.query(`SELECT ${CAMPOS} FROM notes WHERE id = ? AND user_id = ?`, [id, userId])
  return rows[0] ?? null
}

// POST /api/notes — { text }
router.post('/', async (req: Request, res: Response) => {
  try {
    const v = validarNota(req.body?.text)
    if ('erro' in v) return res.status(400).json({ error: v.erro })
    const id = await criarNota(req.userId!, v.texto, formatDateSaoPaulo(new Date()))
    res.status(201).json(await buscarNota(id, req.userId!))
  } catch (err) {
    console.error('[notes] POST /', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// PATCH /api/notes/:id — { text }
router.patch('/:id', async (req: Request, res: Response) => {
  try {
    const v = validarNota(req.body?.text)
    if ('erro' in v) return res.status(400).json({ error: v.erro })
    await pool.query('UPDATE notes SET text = ? WHERE id = ? AND user_id = ?', [v.texto, req.params.id, req.userId])
    const nota = await buscarNota(req.params.id, req.userId!)
    if (!nota) return res.status(404).json({ error: 'Nota não encontrada' })
    res.json(nota)
  } catch (err) {
    console.error('[notes] PATCH /:id', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// DELETE /api/notes/:id
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const [r]: any = await pool.query('DELETE FROM notes WHERE id = ? AND user_id = ?', [req.params.id, req.userId])
    if (!r.affectedRows) return res.status(404).json({ error: 'Nota não encontrada' })
    res.status(204).end()
  } catch (err) {
    console.error('[notes] DELETE /:id', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

export default router
