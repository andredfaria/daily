import { Router } from 'express'
import { z } from 'zod'
import { formatDateSaoPaulo } from '../services/assetMath'
import { ICONES_CATEGORIA } from '../services/expenseCategories'
import { definirOrcamento, orcamentosDoMes } from '../services/orcamentoCategoriaStore'
import {
  apagarDeposito, apagarEconomia, apagarReceita, assinaturasDoUsuario, criarEconomia, criarReceita, depositar,
  editarEconomia, editarReceita, historicoDeSaldo, ignorarAssinatura, listarEconomias, saldoDoMes,
} from '../services/planejamentoStore'
import { dataISO, dinheiro, mesISO, texto, textoOpcional, validarCorpo } from '../services/validacao'
import { ErroHttp } from '../services/erroPublico'
import { rota } from '../middleware/rota'

const router = Router()

const mesDe = (valor: unknown): string => {
  if (valor === undefined) return formatDateSaoPaulo(new Date()).slice(0, 7)
  const r = mesISO.safeParse(valor)
  if (!r.success) throw new ErroHttp(400, 'Mês inválido: use AAAA-MM')
  return r.data
}

// ─── Saldo do mês e receitas ───────────────────────────────────────────────

// GET /api/planejamento/saldo?mes=AAAA-MM
router.get('/saldo', rota(async (req, res) => {
  const [saldo, historico] = await Promise.all([
    saldoDoMes(req.userId!, mesDe(req.query.mes)),
    historicoDeSaldo(req.userId!, 6),
  ])
  res.json({ ...saldo, historico })
}))

const corpoReceita = z.object({
  name: texto(120, 'Nome'),
  amount: dinheiro,
  kind: z.enum(['once', 'monthly']),
  received_on: dataISO,
})

// POST /api/planejamento/receitas — { name, amount, kind, received_on }
router.post('/receitas', validarCorpo(corpoReceita), rota(async (req, res) => {
  await criarReceita(req.userId!, req.body)
  res.status(201).json({ ok: true })
}))

// PATCH /api/planejamento/receitas/:id?mes=AAAA-MM — a mensal muda de `mes` em diante
router.patch('/receitas/:id', validarCorpo(corpoReceita), rota(async (req, res) => {
  await editarReceita(req.userId!, req.params.id, mesDe(req.query.mes), req.body)
  res.json({ ok: true })
}))

// DELETE /api/planejamento/receitas/:id?mes=AAAA-MM — a mensal deixa de valer em `mes`
router.delete('/receitas/:id', rota(async (req, res) => {
  await apagarReceita(req.userId!, req.params.id, mesDe(req.query.mes))
  res.status(204).end()
}))

// ─── Metas de economia ─────────────────────────────────────────────────────

const corpoEconomia = z.object({
  name: texto(60, 'Nome'),
  icon: z.enum(ICONES_CATEGORIA).default('savings'),
  target_amount: dinheiro,
  target_date: dataISO.nullable().default(null),
})

router.get('/economias', rota(async (req, res) => { res.json(await listarEconomias(req.userId!)) }))

router.post('/economias', validarCorpo(corpoEconomia), rota(async (req, res) => {
  await criarEconomia(req.userId!, req.body)
  res.status(201).json({ ok: true })
}))

router.patch('/economias/:id', validarCorpo(corpoEconomia), rota(async (req, res) => {
  await editarEconomia(req.userId!, req.params.id, req.body)
  res.json({ ok: true })
}))

router.delete('/economias/:id', rota(async (req, res) => {
  await apagarEconomia(req.userId!, req.params.id)
  res.status(204).end()
}))

// POST /api/planejamento/economias/:id/depositos — { amount, retirada?, deposited_on, note? }
const corpoDeposito = z.object({
  amount: dinheiro,
  retirada: z.boolean().default(false),
  deposited_on: dataISO,
  note: textoOpcional(120, 'Observação').default(null),
})

router.post('/economias/:id/depositos', validarCorpo(corpoDeposito), rota(async (req, res) => {
  const { amount, retirada, ...resto } = req.body
  await depositar(req.userId!, req.params.id, { ...resto, amount: retirada ? -amount : amount })
  res.status(201).json({ ok: true })
}))

router.delete('/economias/:id/depositos/:depositoId', rota(async (req, res) => {
  await apagarDeposito(req.userId!, req.params.id, req.params.depositoId)
  res.status(204).end()
}))

// ─── Assinaturas ───────────────────────────────────────────────────────────

router.get('/assinaturas', rota(async (req, res) => { res.json(await assinaturasDoUsuario(req.userId!)) }))

// PUT /api/planejamento/assinaturas/ignorar — { chave, ignorar }
router.put('/assinaturas/ignorar', validarCorpo(z.object({ chave: texto(120, 'Assinatura'), ignorar: z.boolean() })),
  rota(async (req, res) => {
    await ignorarAssinatura(req.userId!, req.body.chave, req.body.ignorar)
    res.json(await assinaturasDoUsuario(req.userId!))
  }))

// ─── Limite por categoria ──────────────────────────────────────────────────

router.get('/orcamentos', rota(async (req, res) => {
  res.json(await orcamentosDoMes(req.userId!, mesDe(req.query.mes)))
}))

// PUT /api/planejamento/orcamentos/:categoria — { amount } ; null tira o limite
router.put('/orcamentos/:categoria', validarCorpo(z.object({ amount: dinheiro.nullable() })), rota(async (req, res) => {
  await definirOrcamento(req.userId!, req.params.categoria, req.body.amount)
  res.json({ ok: true })
}))

export default router
