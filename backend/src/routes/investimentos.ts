import { Router } from 'express'
import { z } from 'zod'
import pool from '../db'
import { rota } from '../middleware/rota'
import { formatDateSaoPaulo } from '../services/assetMath'
import { ErroHttp } from '../services/erroPublico'
import {
  apagarOperacao, apagarProvento, criarOperacao, criarProvento, editarOperacao, editarProvento, listarOperacoes, listarProventos,
} from '../services/operacoesStore'
import { csvDoRelatorio } from '../services/relatorioIr'
import { relatorioIr } from '../services/relatorioIrStore'
import { apagarTitulo, criarTitulo, desfazerResgate, editarTitulo, listarRendaFixa, resgatar } from '../services/rendaFixaStore'
import { dataISO, dinheiro, texto, validarCorpo } from '../services/validacao'

/**
 * /api/investimentos — o que envolve os ativos: compras e vendas, proventos,
 * renda fixa, alocação-alvo e o relatório de IR. O cadastro e a cotação de
 * ações, FIIs e cripto ficam em /api/assets.
 */
const router = Router()

const dataAteHoje = dataISO.refine((d) => d <= formatDateSaoPaulo(new Date()), { error: 'A data não pode ser no futuro' })
const numero = (max: number, campo: string) =>
  z.number({ error: `Informe ${campo}` }).finite().min(0, { error: `Informe ${campo}` }).max(max, { error: `Valor alto demais em ${campo}` })

const anoDaQuery = (v: unknown): number => {
  const atual = Number(formatDateSaoPaulo(new Date()).slice(0, 4))
  const ano = v === undefined ? atual : Number(v)
  if (!Number.isInteger(ano) || ano < 2000 || ano > atual) throw new ErroHttp(400, 'Ano inválido')
  return ano
}

// ─── Operações ─────────────────────────────────────────────────────────────

const corpoOperacao = z.object({
  tipo: z.enum(['compra', 'venda', 'posicao'], { error: 'Escolha compra ou venda' }),
  data: dataAteHoje,
  quantidade: numero(1e10, 'a quantidade'),
  preco: numero(1e10, 'o preço'),
  custos: numero(1e8, 'os custos').default(0),
}).refine((o) => o.tipo === 'posicao' || o.quantidade > 0, { error: 'A quantidade precisa ser maior que zero' })

router.get('/operacoes', rota(async (req, res) => {
  res.json(await listarOperacoes(req.userId!, String(req.query.ativo ?? '')))
}))

router.post('/operacoes', validarCorpo(corpoOperacao.and(z.object({ ativo: z.string().max(36) }))), rota(async (req, res) => {
  if (req.body.tipo === 'posicao') throw new ErroHttp(400, 'Para informar a posição, edite o ativo')
  await criarOperacao(req.userId!, req.body.ativo, req.body)
  res.status(201).json(await listarOperacoes(req.userId!, req.body.ativo))
}))

router.put('/operacoes/:id', validarCorpo(corpoOperacao), rota(async (req, res) => {
  await editarOperacao(req.userId!, req.params.id, req.body)
  res.status(204).send()
}))

router.delete('/operacoes/:id', rota(async (req, res) => {
  await apagarOperacao(req.userId!, req.params.id)
  res.status(204).send()
}))

// ─── Proventos ─────────────────────────────────────────────────────────────

const corpoProvento = z.object({
  ativo: z.string({ error: 'Escolha o ativo' }).min(1, { error: 'Escolha o ativo' }).max(36),
  tipo: z.enum(['dividendo', 'jcp', 'rendimento'], { error: 'Escolha o tipo do provento' }),
  data: dataAteHoje,
  valor: dinheiro,
})

router.get('/proventos', rota(async (req, res) => {
  res.json(await listarProventos(req.userId!, anoDaQuery(req.query.ano)))
}))

router.post('/proventos', validarCorpo(corpoProvento), rota(async (req, res) => {
  await criarProvento(req.userId!, req.body)
  res.status(201).json({ ok: true })
}))

router.put('/proventos/:id', validarCorpo(corpoProvento.partial({ ativo: true })), rota(async (req, res) => {
  await editarProvento(req.userId!, req.params.id, req.body)
  res.json({ ok: true })
}))

router.delete('/proventos/:id', rota(async (req, res) => {
  await apagarProvento(req.userId!, req.params.id)
  res.status(204).send()
}))

// ─── Renda fixa ────────────────────────────────────────────────────────────

const TIPOS_RENDA_FIXA = ['cdb', 'lci_lca', 'tesouro', 'cri_cra', 'debenture', 'outro'] as const

const corpoTitulo = z.object({
  nome: texto(80, 'Nome'),
  tipo: z.enum(TIPOS_RENDA_FIXA, { error: 'Escolha o tipo do título' }),
  indexador: z.enum(['cdi', 'selic', 'ipca', 'pre'], { error: 'Escolha como o título rende' }),
  taxa: z.number({ error: 'Informe a taxa' }).finite().min(0, { error: 'A taxa não pode ser negativa' }).max(1000, { error: 'Taxa alta demais' }),
  valor: dinheiro,
  inicio: dataAteHoje,
  vencimento: dataISO.nullable().default(null),
  isento: z.boolean().default(false),
})
  .refine((t) => !t.vencimento || t.vencimento > t.inicio, { error: 'O vencimento precisa ser depois da aplicação' })
  .refine((t) => t.taxa > 0 || t.indexador === 'selic' || t.indexador === 'ipca', { error: 'Informe a taxa' })

router.get('/renda-fixa', rota(async (req, res) => {
  res.json(await listarRendaFixa(req.userId!))
}))

router.post('/renda-fixa', validarCorpo(corpoTitulo), rota(async (req, res) => {
  await criarTitulo(req.userId!, req.body)
  res.status(201).json(await listarRendaFixa(req.userId!))
}))

router.put('/renda-fixa/:id', validarCorpo(corpoTitulo), rota(async (req, res) => {
  await editarTitulo(req.userId!, req.params.id, req.body)
  res.json(await listarRendaFixa(req.userId!))
}))

router.delete('/renda-fixa/:id', rota(async (req, res) => {
  await apagarTitulo(req.userId!, req.params.id)
  res.json(await listarRendaFixa(req.userId!))
}))

const corpoResgate = z.object({ data: dataAteHoje, valor: dinheiro, tudo: z.boolean() })

router.post('/renda-fixa/:id/resgate', validarCorpo(corpoResgate), rota(async (req, res) => {
  await resgatar(req.userId!, req.params.id, req.body)
  res.json(await listarRendaFixa(req.userId!))
}))

router.delete('/renda-fixa/:id/resgate', rota(async (req, res) => {
  await desfazerResgate(req.userId!, req.params.id)
  res.json(await listarRendaFixa(req.userId!))
}))

// ─── Alocação-alvo ─────────────────────────────────────────────────────────

const CLASSES = ['stock', 'fii', 'crypto', 'renda_fixa'] as const
const pct = z.number().finite().min(0).max(100)
const corpoAlocacao = z.object({ stock: pct, fii: pct, crypto: pct, renda_fixa: pct }).refine((a) => {
  const total = CLASSES.reduce((s, c) => s + a[c], 0)
  return total === 0 || Math.abs(total - 100) < 0.01
}, { error: 'As metas precisam somar 100%' })

async function lerAlocacao(userId: string) {
  const [rows]: any = await pool.query('SELECT asset_class, target_pct FROM allocation_targets WHERE user_id = ?', [userId])
  const gravadas = new Map<string, number>(rows.map((r: any) => [r.asset_class, Number(r.target_pct)]))
  return Object.fromEntries(CLASSES.map((c) => [c, gravadas.get(c) ?? 0]))
}

router.get('/alocacao', rota(async (req, res) => {
  res.json(await lerAlocacao(req.userId!))
}))

router.put('/alocacao', validarCorpo(corpoAlocacao), rota(async (req, res) => {
  await pool.query(
    'INSERT INTO allocation_targets (user_id, asset_class, target_pct) VALUES ? ON DUPLICATE KEY UPDATE target_pct = VALUES(target_pct)',
    [CLASSES.map((c) => [req.userId, c, req.body[c]])],
  )
  res.json(await lerAlocacao(req.userId!))
}))

// ─── Relatório de IR ───────────────────────────────────────────────────────

router.get('/ir', rota(async (req, res) => {
  res.json(await relatorioIr(req.userId!, anoDaQuery(req.query.ano)))
}))

router.get('/ir/csv', rota(async (req, res) => {
  const relatorio = await relatorioIr(req.userId!, anoDaQuery(req.query.ano))
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="rotina-ir-${relatorio.ano}.csv"`)
  res.send(csvDoRelatorio(relatorio))
}))

export default router
