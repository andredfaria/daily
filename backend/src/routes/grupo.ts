import { Router } from 'express'
import { z } from 'zod'
import { rota } from '../middleware/rota'
import { cancelarConvite, convidar, entrar, lerConvite, tirarDoGrupo, verGrupo } from '../services/grupoStore'
import { validarCorpo } from '../services/validacao'

/** Grupo que divide contas. Compartilhar cada conta é no PATCH /api/bills/:id { shared }. */
const router = Router()

// GET /api/grupo — null quando a pessoa não está em nenhum
router.get('/', rota(async (req, res) => {
  res.json(await verGrupo(req.userId!))
}))

// POST /api/grupo/convite — o código só aparece aqui; o banco guarda o hash
router.post('/convite', rota(async (req, res) => {
  res.status(201).json(await convidar(req.userId!))
}))

router.delete('/convite', rota(async (req, res) => {
  await cancelarConvite(req.userId!)
  res.status(204).end()
}))

// GET /api/grupo/convite/:codigo — quem convidou, para a tela de aceite
router.get('/convite/:codigo', rota(async (req, res) => {
  res.json(await lerConvite(req.params.codigo))
}))

const corpoEntrar = z.object({ codigo: z.string({ error: 'Informe o convite' }).min(1, 'Informe o convite').max(64) })

// POST /api/grupo/entrar — { codigo }
router.post('/entrar', validarCorpo(corpoEntrar), rota(async (req, res) => {
  await entrar(req.userId!, req.body.codigo)
  res.json(await verGrupo(req.userId!))
}))

// DELETE /api/grupo/pessoas/:id — com o próprio id, sai do grupo
router.delete('/pessoas/:id', rota(async (req, res) => {
  await tirarDoGrupo(req.userId!, req.params.id)
  res.status(204).end()
}))

export default router
