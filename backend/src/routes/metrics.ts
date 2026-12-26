import { Router, Request, Response } from 'express'
import pool from '../db'
import { formatDateSaoPaulo } from '../services/assetMath'
import { MAX_MEDIDAS, Medida, validarMedida, validarValor } from '../services/medidas'
import { carregarMedidas, criarMedida, seriesDasMedidas } from '../services/medidaStore'
import { somarDias } from '../services/whatsappCommands'

/** Medidas (/api/metrics): água, peso, sono e o que mais o usuário criar. */
const router = Router()

/** Janela da série e do "último valor" mostrados no app. */
const DIAS = 90

const erro500 = (res: Response, onde: string, err: unknown) => {
  console.error(`[metrics] ${onde}`, err)
  res.status(500).json({ error: 'Erro interno do servidor' })
}

async function resposta(userId: string) {
  const medidas = await carregarMedidas(userId)
  const hoje = formatDateSaoPaulo(new Date())
  const series = await seriesDasMedidas(userId, medidas, somarDias(hoje, -(DIAS - 1)), hoje)
  return medidas.map((m) => ({
    id: m.id, name: m.nome, unit: m.unidade, mode: m.modo, goal: m.meta,
    series: (series.get(m.id) ?? []).map((p) => ({ date: p.dia, value: p.valor })),
  }))
}

const minhaMedida = async (userId: string, id: string): Promise<Medida | null> =>
  (await carregarMedidas(userId)).find((m) => m.id === id) ?? null

// GET /api/metrics — medidas com um valor por dia nos últimos 90 dias
router.get('/', async (req: Request, res: Response) => {
  try {
    res.json(await resposta(req.userId!))
  } catch (err) {
    erro500(res, 'GET /', err)
  }
})

// POST /api/metrics — { name, unit, mode: 'sum' | 'last', goal? }
router.post('/', async (req: Request, res: Response) => {
  try {
    const v = validarMedida(req.body)
    if ('erro' in v) return res.status(400).json({ error: v.erro })
    if ((await carregarMedidas(req.userId!)).length >= MAX_MEDIDAS) {
      return res.status(409).json({ error: `Limite de ${MAX_MEDIDAS} medidas atingido` })
    }
    await criarMedida(req.userId!, v)
    res.status(201).json(await resposta(req.userId!))
  } catch (err: any) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Você já tem uma medida com esse nome' })
    erro500(res, 'POST /', err)
  }
})

// DELETE /api/metrics/entries/:id (antes de /:id)
router.delete('/entries/:id', async (req: Request, res: Response) => {
  try {
    const [r]: any = await pool.query('DELETE FROM metric_entries WHERE id = ? AND user_id = ?', [req.params.id, req.userId])
    if (!r.affectedRows) return res.status(404).json({ error: 'Registro não encontrado' })
    res.status(204).end()
  } catch (err) {
    erro500(res, 'DELETE /entries/:id', err)
  }
})

// PUT /api/metrics/:id — mesmos campos do POST
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const v = validarMedida(req.body)
    if ('erro' in v) return res.status(400).json({ error: v.erro })
    if (!await minhaMedida(req.userId!, req.params.id)) return res.status(404).json({ error: 'Medida não encontrada' })
    await pool.query(
      'UPDATE metrics SET name = ?, unit = ?, mode = ?, goal = ? WHERE id = ? AND user_id = ?',
      [v.nome, v.unidade, v.modo, v.meta, req.params.id, req.userId],
    )
    res.json(await resposta(req.userId!))
  } catch (err: any) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Você já tem uma medida com esse nome' })
    erro500(res, 'PUT /:id', err)
  }
})

// DELETE /api/metrics/:id — apaga a medida e todos os registros dela
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const [r]: any = await pool.query('DELETE FROM metrics WHERE id = ? AND user_id = ?', [req.params.id, req.userId])
    if (!r.affectedRows) return res.status(404).json({ error: 'Medida não encontrada' })
    res.status(204).end()
  } catch (err) {
    erro500(res, 'DELETE /:id', err)
  }
})

// GET /api/metrics/:id/entries — os 30 registros mais recentes
router.get('/:id/entries', async (req: Request, res: Response) => {
  try {
    const [rows]: any = await pool.query(
      `SELECT id, value, DATE_FORMAT(entry_date, '%Y-%m-%d') AS date, source
         FROM metric_entries WHERE metric_id = ? AND user_id = ?
        ORDER BY entry_date DESC, created_at DESC, id LIMIT 30`,
      [req.params.id, req.userId],
    )
    res.json(rows.map((r: any) => ({ ...r, value: Number(r.value) })))
  } catch (err) {
    erro500(res, 'GET /:id/entries', err)
  }
})

// POST /api/metrics/:id/entries — { value, date? } (padrão: hoje; nunca no futuro)
router.post('/:id/entries', async (req: Request, res: Response) => {
  try {
    const valor = validarValor(req.body?.value)
    if (valor === null) return res.status(400).json({ error: 'Valor inválido' })
    const hoje = formatDateSaoPaulo(new Date())
    const dia = req.body.date ?? hoje
    if (typeof dia !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dia) || isNaN(Date.parse(dia)) || somarDias(dia, 0) !== dia) {
      return res.status(400).json({ error: 'Data inválida' })
    }
    if (dia > hoje) return res.status(400).json({ error: 'A data não pode ser no futuro' })
    if (!await minhaMedida(req.userId!, req.params.id)) return res.status(404).json({ error: 'Medida não encontrada' })
    await pool.query(
      "INSERT INTO metric_entries (metric_id, user_id, value, entry_date, source) VALUES (?, ?, ?, ?, 'app')",
      [req.params.id, req.userId, valor, dia],
    )
    res.status(201).json(await resposta(req.userId!))
  } catch (err) {
    erro500(res, 'POST /:id/entries', err)
  }
})

export default router
