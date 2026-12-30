import crypto from 'crypto'
import pool from '../db'
import {
  Resultado,
  anotarGastos,
  cancelarPorMensagem,
  contasParaPagar,
  guardarLembrete,
  guardarNota,
  marcarItem,
  pagarConta,
  pagarOcorrencia,
  registrarMedida,
  verCarteira,
  verContas,
  verHoje,
  verLembretes,
  verNotas,
  verResumo,
} from './acoesWhatsapp'
import { registrarAtividade, nomeDoComando, eventoDeComando } from './activityLog'
import { formatDateSaoPaulo } from './assetMath'
import { lerMensagemLivre } from './assistente'
import { assistenteLigado, atenderMensagemLivre } from './assistenteWhatsapp'
import { assistenteDisponivel } from './claude'
import { COM_DONO, contaVisivel, nomeDaConta } from './contaVisivel'
import { desfazerUltima, registrarAcoes } from './desfazer'
import { carregarCategorias } from './expenseCategoryStore'
import { lerLembrete, pareceLembrete } from './lembreteTexto'
import { claimMessage, releaseMessageClaim, releaseMessageClaimIfUndelivered } from './messageClaim'
import { sendTextToChat, resolveLid } from './waha'
import {
  Comando,
  ContaParaPagar,
  argumentosDoComando,
  candidatosDoRemetente,
  ehGrupo,
  idCurtoDaMensagem,
  idDaMensagem,
  parseComando,
  parseGasto,
  parsePaguei,
  reacaoDePagamento,
  textoAjuda,
  textoContaJaPaga,
  textoDaMensagem,
  textoUsoGasto,
  textoUsoMarcar,
  textoUsoPaguei,
  textoVariavelSemValor,
} from './whatsappCommands'

/**
 * Mensagens recebidas no WhatsApp: o evento `message` do WAHA chega aqui pelo
 * webhook. Texto começando com "/" ou pedindo um lembrete ("me lembra de…") é
 * comando. O resto só tem resposta de quem ligou o assistente; dos outros, e de
 * quem não usa o app, é ignorado em silêncio e não sai do servidor.
 */
export async function handleIncomingMessage(data: any): Promise<void> {
  // fromMe são as próprias mensagens do bot — responder a elas seria um laço.
  if (data?.fromMe || ehGrupo(data)) return

  const textoRecebido = textoDaMensagem(data) ?? ''
  const semBarra = pareceLembrete(textoRecebido)
  const comando = semBarra ? 'lembrar' : parseComando(textoRecebido)
  const livre = !comando && assistenteDisponivel() ? lerMensagemLivre(data) : null
  if (!comando && !livre) return

  const mensagemId = idDaMensagem(data)
  const chatId = typeof data?.from === 'string' ? data.from : null
  if (!mensagemId || !chatId) {
    console.warn('[comandos] mensagem sem id ou remetente — ignorada')
    return
  }

  const userId = await acharUsuario(data)
  if (!userId) {
    if (comando) console.log(`[comandos] ${comando} de remetente que não é usuário do app — ignorado`)
    return
  }
  if (livre && !await assistenteLigado(userId)) return

  // Só o nome do comando vai para o log: os argumentos são texto do usuário.
  const nomeLog = livre ? (livre.tipo === 'foto' ? 'cupom' : 'assistente') : semBarra ? '/lembrar' : nomeDoComando(textoRecebido)
  await responderUmaVez(userId, chatId, mensagemId, nomeLog, !!livre || PRIVADOS.has(comando!), (refKey) => (livre
    ? atenderMensagemLivre(userId, livre, refKey)
    : executarComando(comando!, userId, semBarra ? textoRecebido : argumentosDoComando(textoRecebido), refKey)))
}

/** Comandos cuja resposta repete texto da pessoa ou traz dado de saúde: o log guarda só que ela saiu. */
const PRIVADOS: ReadonlySet<Comando> = new Set<Comando>(['lembrar', 'lembretes', 'cancelar', 'nota', 'notas', 'registrar'])

/**
 * Reação do usuário a uma mensagem do bot. Só interessa 👍/✅ num lembrete de
 * conta: marca aquele vencimento como pago. Qualquer outra é ignorada em
 * silêncio, como a mensagem comum.
 */
export async function handleReaction(data: any): Promise<void> {
  if (data?.fromMe || ehGrupo(data) || !reacaoDePagamento(data?.reaction?.text)) return

  const idLembrete = idCurtoDaMensagem(data.reaction.messageId)
  const eventoId = idDaMensagem(data)
  const chatId = typeof data.from === 'string' ? data.from : null
  if (!idLembrete || !eventoId || !chatId) return

  const userId = await acharUsuario(data)
  if (!userId) return

  // O lembrete é de quem recebeu; a conta pode ser compartilhada por outra
  // pessoa do grupo, e nesse caso ainda precisa estar visível para ela.
  const [rows]: any = await pool.query(
    `SELECT b.id AS bill_id, ${nomeDaConta()} AS name, b.is_fixed, o.id, o.amount, o.amount_is_actual, o.paid_at
       FROM notifications n
       JOIN bill_occurrences o ON o.id = n.bill_occurrence_id
       JOIN bills b ON b.id = o.bill_id ${COM_DONO}
      WHERE n.user_id = ? AND ${contaVisivel()} AND n.waha_message_id LIKE ?
      LIMIT 1`,
    [userId, userId, userId, userId, `%${idLembrete}`],
  )
  if (!rows.length) return
  const r = rows[0]
  const conta: ContaParaPagar = { billId: r.bill_id, nome: r.name, variavel: !r.is_fixed }
  const ocorrencia = { id: r.id, amount: Number(r.amount), amount_is_actual: Number(r.amount_is_actual) ? 1 : 0 }

  await responderUmaVez(userId, chatId, eventoId, 'reacao', false, async () => {
    if (r.paid_at) return { texto: textoContaJaPaga(conta.nome, new Date(r.paid_at).toISOString()) }
    // Reagir não diz quanto veio: sem o valor real do mês, pede pelo /paguei.
    if (conta.variavel && !ocorrencia.amount_is_actual) {
      return { texto: textoVariavelSemValor(conta.nome, conta.nome, ocorrencia.amount) }
    }
    return pagarOcorrencia(userId, conta, ocorrencia)
  })
}

/** Trava, monta a resposta, registra e envia: o mesmo caminho da mensagem e da reação. */
async function responderUmaVez(
  userId: string, chatId: string, mensagemId: string, nomeLog: string | null, privado: boolean,
  montar: (refKey: string) => ReturnType<typeof atenderMensagemLivre>,
): Promise<void> {
  // Id da mensagem pode passar dos 60 caracteres de ref_key; o hash cabe e
  // continua único por mensagem. A trava vem antes da resposta porque quase tudo
  // aqui grava: reentrega do webhook não pode anotar o gasto duas vezes.
  const refKey = crypto.createHash('sha256').update(mensagemId).digest('hex').slice(0, 40)
  if (!await claimMessage(userId, 'command_reply', refKey)) {
    void registrarAtividade({ userId, kind: 'msg_enviada', status: 'ignorado', ref: 'resposta_comando', error: 'trava já tomada' })
    return
  }

  let resposta: Awaited<ReturnType<typeof montar>>
  try {
    resposta = await montar(refKey)
    await registrarAcoes(userId, resposta?.acoes ?? [])
  } catch (err) {
    void registrarAtividade(eventoDeComando(userId, nomeLog, { erro: err }))
    // Nada foi enviado: a reentrega pode tentar de novo.
    await releaseMessageClaim(userId, 'command_reply', refKey)
    throw err
  }
  // Um único evento por mensagem tratada, depois de montar a resposta.
  void registrarAtividade(eventoDeComando(userId, nomeLog, resposta?.erro && { erro: resposta.erro }))
  if (!resposta) return

  try {
    await sendTextToChat(chatId, resposta.texto, { userId, tipo: 'resposta_comando', privado })
  } catch (err) {
    await releaseMessageClaimIfUndelivered(userId, 'command_reply', refKey, err)
    throw err
  }
  console.log(`[comandos] ${nomeLog} respondido para ${userId}`)
}

async function buscarUsuario(candidatos: string[]): Promise<string | null> {
  if (candidatos.length === 0) return null
  const [rows]: any = await pool.query(
    `SELECT id FROM users WHERE is_active = 1 AND whatsapp_number IN (${candidatos.map(() => '?').join(', ')}) LIMIT 1`,
    candidatos,
  )
  return rows[0]?.id ?? null
}

async function acharUsuario(data: any): Promise<string | null> {
  const candidatos = candidatosDoRemetente(data)
  const achado = await buscarUsuario(candidatos)
  if (achado) return achado

  // Chat por LID sem telefone no payload e usuário gravado pelo telefone:
  // o WAHA sabe o número por trás do LID.
  for (const lid of candidatos.filter((c) => c.endsWith('@lid'))) {
    const pn = await resolveLid(lid)
    if (!pn) continue
    const porTelefone = await buscarUsuario(candidatosDoRemetente({ from: pn }))
    if (porTelefone) return porTelefone
  }
  return null
}

async function executarComando(comando: Comando, userId: string, args: string, refKey: string): Promise<Resultado> {
  const hoje = formatDateSaoPaulo(new Date())
  switch (comando) {
    case 'contas':
      return { texto: await verContas(userId, hoje) }
    case 'carteira':
      return { texto: await verCarteira(userId, hoje) }
    case 'hoje':
      return { texto: await verHoje(userId, hoje) }
    case 'lembretes':
      return { texto: await verLembretes(userId) }
    case 'gasto': {
      const categorias = await carregarCategorias(userId)
      const gasto = parseGasto(args, categorias)
      return gasto ? anotarGastos(userId, [{ ...gasto, data: hoje }], categorias, hoje, refKey) : { texto: textoUsoGasto() }
    }
    case 'marcar':
      return args ? marcarItem(userId, args, hoje) : { texto: textoUsoMarcar() }
    case 'paguei': {
      const contas = await contasParaPagar(userId)
      const pedido = parsePaguei(args, contas.map((c) => c.nome))
      return pedido ? pagarConta(userId, contas, pedido) : { texto: textoUsoPaguei() }
    }
    case 'lembrar':
      return guardarLembrete(userId, lerLembrete(args, new Date()), refKey)
    case 'nota':
      return guardarNota(userId, args, hoje, refKey)
    case 'notas':
      return { texto: await verNotas(userId) }
    case 'resumo':
      return { texto: await verResumo(userId, hoje) }
    case 'cancelar':
      return cancelarPorMensagem(userId, args)
    case 'registrar':
      return registrarMedida(userId, args, hoje, refKey)
    case 'desfazer':
      return { texto: await desfazerUltima(userId) }
    case 'ajuda':
    case 'desconhecido':
      return { texto: textoAjuda(comando === 'desconhecido', assistenteDisponivel() ? await assistenteLigado(userId) : null) }
  }
}
