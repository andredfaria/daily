import { Router } from 'express'
import { z } from 'zod'
import { rota } from '../middleware/rota'
import { formatDateSaoPaulo } from '../services/assetMath'
import { MAX_TEXTO_NOTA, apagarNota, buscarNotas, criarNota, editarNota, linhaDoTempo } from '../services/diario'
import { ErroHttp } from '../services/erroPublico'
import { dataISO, texto, validarCorpo } from '../services/validacao'

/** /api/diario — notas e a linha do tempo por dia. */
const router = Router()

const corpoNota = z.object({
  texto: texto(MAX_TEXTO_NOTA, 'Nota'),
  data: dataISO.refine((d) => d <= formatDateSaoPaulo(new Date()), { error: 'A nota não pode ficar em um dia que ainda não chegou' })
    .default(() => formatDateSaoPaulo(new Date())),
  /** Quando foi escrita; só o Desfazer manda, para a nota voltar como era. */
  em: z.iso.datetime().optional(),
})

// GET /?ate=AAAA-MM-DD — 14 dias corridos até `ate` (hoje, sem o parâmetro)
router.get('/', rota(async (req, res) => {
  const hoje = formatDateSaoPaulo(new Date())
  const ate = req.query.ate === undefined ? hoje : dataISO.safeParse(req.query.ate).data
  if (!ate) throw new ErroHttp(400, 'Data inválida: use AAAA-MM-DD')
  res.json(await linhaDoTempo(req.userId!, ate < hoje ? ate : hoje))
}))

router.get('/notas', rota(async (req, res) => {
  res.json(await buscarNotas(req.userId!, String(req.query.busca ?? '').trim().slice(0, 100)))
}))

router.post('/notas', validarCorpo(corpoNota), rota(async (req, res) => {
  await criarNota(req.userId!, req.body.texto, req.body.data, null, req.body.em && new Date(req.body.em))
  res.status(201).json({ ok: true })
}))

router.put('/notas/:id', validarCorpo(corpoNota), rota(async (req, res) => {
  if (!await editarNota(req.userId!, req.params.id, req.body.texto, req.body.data)) throw new ErroHttp(404, 'Nota não encontrada')
  res.json({ ok: true })
}))

router.delete('/notas/:id', rota(async (req, res) => {
  if (!await apagarNota(req.userId!, req.params.id)) throw new ErroHttp(404, 'Nota não encontrada')
  res.status(204).end()
}))

export default router
