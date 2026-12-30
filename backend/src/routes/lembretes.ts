import { Router } from 'express'
import { z } from 'zod'
import { rota } from '../middleware/rota'
import { instanteSP } from '../services/datas'
import { ErroHttp } from '../services/erroPublico'
import { MAX_TEXTO_LEMBRETE, proximoDisparo, type Lembrete } from '../services/lembreteTexto'
import {
  MAX_LEMBRETES_ATIVOS, cancelarLembrete, contarLembretesAtivos, criarLembrete, editarLembrete, listarLembretes,
} from '../services/lembretes'
import { dataISO, texto, validarCorpo } from '../services/validacao'

/** /api/lembretes — lembretes livres. Pelo WhatsApp eles entram por /lembrar. */
const router = Router()

const corpo = z.object({
  texto: texto(MAX_TEXTO_LEMBRETE, 'Lembrete'),
  /** Dia do envio; na repetição, a partir de quando vale. */
  data: dataISO,
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: 'Hora inválida: use HH:MM' }),
  repeticao: z.discriminatedUnion('tipo', [
    z.object({ tipo: z.literal('once') }),
    z.object({ tipo: z.literal('weekly'), dias: z.array(z.number().int().min(0).max(6)).min(1, { error: 'Escolha pelo menos um dia da semana' }).max(7) }),
    z.object({ tipo: z.literal('monthly'), dia: z.number().int().min(1).max(31) }),
  ]).default({ tipo: 'once' }),
})

function montar({ texto: assunto, data, hora, repeticao }: z.infer<typeof corpo>): Lembrete {
  const agora = new Date()
  if (repeticao.tipo === 'once') {
    const quando = instanteSP(data, hora)
    if (quando <= agora) throw new ErroHttp(400, 'Esse horário já passou. Escolha um que ainda vai chegar')
    return { texto: assunto, quando, repeticao }
  }
  const comeco = new Date(instanteSP(data, '00:00').getTime() - 1)
  return { texto: assunto, repeticao, quando: proximoDisparo(repeticao, hora, comeco > agora ? comeco : agora) }
}

router.get('/', rota(async (req, res) => {
  res.json(await listarLembretes(req.userId!))
}))

router.post('/', validarCorpo(corpo), rota(async (req, res) => {
  const lembrete = montar(req.body)
  if (await contarLembretesAtivos(req.userId!) >= MAX_LEMBRETES_ATIVOS) {
    throw new ErroHttp(409, `Limite de ${MAX_LEMBRETES_ATIVOS} lembretes marcados. Apague algum antes`)
  }
  await criarLembrete(req.userId!, lembrete)
  res.status(201).json(await listarLembretes(req.userId!))
}))

router.put('/:id', validarCorpo(corpo), rota(async (req, res) => {
  if (!await editarLembrete(req.userId!, req.params.id, montar(req.body))) throw new ErroHttp(404, 'Lembrete não encontrado')
  res.json(await listarLembretes(req.userId!))
}))

router.delete('/:id', rota(async (req, res) => {
  if (!await cancelarLembrete(req.userId!, req.params.id)) throw new ErroHttp(404, 'Lembrete não encontrado')
  res.json(await listarLembretes(req.userId!))
}))

export default router
