import { Router, Request, Response } from 'express'
import { agoraSaoPaulo, descreverQuando, validarLembrete } from '../services/lembretes'
import {
  LembreteSalvo, MAX_LEMBRETES, atualizarLembrete, buscarLembrete, cancelarLembrete, criarLembrete, listarLembretes,
} from '../services/lembreteStore'

/** Lembretes livres (/api/reminders): os do /lembrar e os criados no app. */
const router = Router()

const paraApi = (l: LembreteSalvo) => ({
  id: l.id,
  text: l.texto,
  recurrence: l.recorrencia,
  day: l.dia,
  date: l.data,
  time: l.hora,
  label: descreverQuando(l, agoraSaoPaulo().data),
  source: l.origem,
  failed: l.situacao === 'failed',
})

const erro500 = (res: Response, onde: string, err: unknown) => {
  console.error(`[reminders] ${onde}`, err)
  res.status(500).json({ error: 'Erro interno do servidor' })
}

// GET /api/reminders — por ordem de chegada; inclui o único que não pôde ser enviado
router.get('/', async (req: Request, res: Response) => {
  try {
    res.json((await listarLembretes(req.userId!, true)).map(paraApi))
  } catch (err) {
    erro500(res, 'GET /', err)
  }
})

// POST /api/reminders — { text, recurrence, date?, day?, time }
router.post('/', async (req: Request, res: Response) => {
  try {
    const v = validarLembrete(req.body, agoraSaoPaulo())
    if ('erro' in v) return res.status(400).json({ error: v.erro })
    const id = await criarLembrete(req.userId!, v.lembrete)
    if (!id) return res.status(409).json({ error: `Limite de ${MAX_LEMBRETES} lembretes atingido` })
    res.status(201).json(paraApi((await buscarLembrete(req.userId!, id))!))
  } catch (err) {
    erro500(res, 'POST /', err)
  }
})

// PUT /api/reminders/:id — o lembrete inteiro, com os campos do POST
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const v = validarLembrete(req.body, agoraSaoPaulo())
    if ('erro' in v) return res.status(400).json({ error: v.erro })
    await atualizarLembrete(req.userId!, req.params.id, v.lembrete)
    const salvo = await buscarLembrete(req.userId!, req.params.id)
    if (!salvo) return res.status(404).json({ error: 'Lembrete não encontrado' })
    res.json(paraApi(salvo))
  } catch (err) {
    erro500(res, 'PUT /:id', err)
  }
})

// DELETE /api/reminders/:id
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    if (!await cancelarLembrete(req.userId!, req.params.id)) return res.status(404).json({ error: 'Lembrete não encontrado' })
    res.status(204).end()
  } catch (err) {
    erro500(res, 'DELETE /:id', err)
  }
})

export default router
