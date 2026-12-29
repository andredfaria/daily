import express, { Router } from 'express'
import { z } from 'zod'
import { rota } from '../middleware/rota'
import { formatDateSaoPaulo } from '../services/assetMath'
import { ErroHttp } from '../services/erroPublico'
import { ErroExtrato, MAX_LANCAMENTOS, lerExtrato } from '../services/extrato'
import { montarPrevia } from '../services/importacaoExtrato'
import { carregarConhecidos, desfazerImportacao, gravarImportacao, importacoesRecentes } from '../services/importacaoStore'
import { dataISO, dinheiro, texto, validarCorpo } from '../services/validacao'

/** /api/expenses/importar — extrato OFX/CSV: prévia, gravação do que foi escolhido e desfazer. */
const router = Router()

// O arquivo vem como texto no corpo. O nginx aceita até 4 MB em /api/.
router.use(express.json({ limit: '4mb' }))

const corpoPrevia = z.object({
  conteudo: z.string({ error: 'Escolha um arquivo' }).min(1, { error: 'O arquivo está vazio' }),
  positivoEhGasto: z.boolean().optional(),
})

// POST /previa — nada é gravado
router.post('/previa', validarCorpo(corpoPrevia), rota(async (req, res) => {
  const { conteudo, positivoEhGasto } = req.body
  let extrato
  try {
    extrato = lerExtrato(conteudo, formatDateSaoPaulo(new Date()), positivoEhGasto)
  } catch (err) {
    if (err instanceof ErroExtrato) throw new ErroHttp(422, err.message)
    throw err
  }
  const datas = extrato.lancamentos.map((l) => l.data).sort()
  const de = datas[0]
  const ate = datas[datas.length - 1]
  const { formato, cartao, ignoradas } = extrato
  res.json({
    formato, cartao, ignoradas, positivoEhGasto: extrato.positivoEhGasto, de, ate,
    ...montarPrevia(extrato, await carregarConhecidos(req.userId!, de, ate)),
  })
}))

const lancamento = z.object({
  ref: z.string().regex(/^[0-9a-f]{40}$/),
  data: dataISO,
  descricao: texto(120, 'Descrição'),
  valor: dinheiro,
})

const corpoImportar = z.object({
  gastos: z.array(lancamento.extend({ categoria: z.string().max(36) })).max(MAX_LANCAMENTOS).default([]),
  receitas: z.array(lancamento).max(MAX_LANCAMENTOS).default([]),
}).refine((d) => d.gastos.length + d.receitas.length > 0, { error: 'Escolha pelo menos um lançamento' })

router.post('/', validarCorpo(corpoImportar), rota(async (req, res) => {
  res.status(201).json(await gravarImportacao(req.userId!, req.body.gastos, req.body.receitas))
}))

router.get('/recentes', rota(async (req, res) => {
  res.json(await importacoesRecentes(req.userId!))
}))

router.delete('/:lote', rota(async (req, res) => {
  const apagados = await desfazerImportacao(req.userId!, req.params.lote)
  if (apagados === 0) throw new ErroHttp(404, 'Importação não encontrada')
  res.json({ apagados })
}))

export default router
