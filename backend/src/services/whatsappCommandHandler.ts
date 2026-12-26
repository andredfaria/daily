import crypto from 'crypto'
import pool from '../db'
import { sendTextToChat, resolveLid } from './waha'
import { registrarAtividade, nomeDoComando, eventoDeComando } from './activityLog'
import { fetchQuote } from './quotes'
import { carregarCategorias } from './expenseCategoryStore'
import { nomeCategoria } from './expenseCategories'
import { formatDateSaoPaulo } from './assetMath'
import { variacaoPeriodo, SnapshotDoDia } from './benchmarkMath'
import { ErroPagamento, OcorrenciaPaga, marcarPaga, ocorrenciaAtualDaConta } from './billPayment'
import { desfazerUltimaAcao, guardarUltimaAcao } from './desfazer'
import { textoNotas, textoUsoNota, validarNota } from './notas'
import { agoraSaoPaulo, lerLembrete, textoErroLembrete, textoLembreteCriado, textoLembretes } from './lembretes'
import { MAX_LEMBRETES, cancelarLembrete, criarLembrete, listarLembretes } from './lembreteStore'
import { linhaDaCategoria } from './limiteCategoria'
import { usoDasCategorias } from './limiteCategoriaAviso'
import {
  MAX_MEDIDAS, acharMedida, lerRegistro, linhaMedida, medidaPronta, textoMedidaAmbigua, textoMedidaNaoEncontrada, textoMedidas, textoRegistrado,
} from './medidas'
import { carregarMedidas, criarMedida, seriesDasMedidas } from './medidaStore'
import { variacaoDaConta } from './variacaoConta'
import { SituacaoDoLimite, blocoFimDeSemanaAtual, situacaoDoLimite, ultimoDiaDoMes } from './orcamentoGastos'
import { claimMessage, releaseMessageClaim, releaseMessageClaimIfUndelivered } from './messageClaim'
import {
  Comando,
  ContaAVencer,
  ContaParaPagar,
  acharConta,
  PollDeHoje,
  PollParaMarcar,
  acharItem,
  argumentosDoComando,
  casarPorNome,
  candidatosDoRemetente,
  ehGrupo,
  idCurtoDaMensagem,
  idDaMensagem,
  lerListaJson,
  linhaVariacao,
  parseComando,
  parseGasto,
  parsePaguei,
  reacaoDePagamento,
  somarDias,
  textoAjuda,
  textoCarteira,
  textoContaAmbigua,
  textoContaJaPaga,
  textoContaNaoEncontrada,
  textoContaPaga,
  textoContaSemVencimento,
  textoContas,
  textoDaMensagem,
  textoGastoAnotado,
  textoHoje,
  textoItemAmbiguo,
  textoItemNaoEncontrado,
  textoJaMarcado,
  textoMarcado,
  textoResumo,
  textoUsoGasto,
  textoUsoMarcar,
  textoUsoPaguei,
  textoVariavelSemValor,
  unirMarcados,
} from './whatsappCommands'

/**
 * Comandos por WhatsApp: o evento `message` do WAHA chega aqui pelo webhook.
 * Só texto começando com "/" vindo de um usuário do app recebe resposta; o
 * resto é ignorado em silêncio.
 */
export async function handleIncomingMessage(data: any): Promise<void> {
  // fromMe são as próprias mensagens do bot — responder a elas seria um laço.
  if (data?.fromMe || ehGrupo(data)) return

  const textoRecebido = textoDaMensagem(data)
  const comando = parseComando(textoRecebido)
  if (!comando || textoRecebido === null) return

  const mensagemId = idDaMensagem(data)
  const chatId = typeof data?.from === 'string' ? data.from : null
  if (!mensagemId || !chatId) {
    console.warn('[comandos] mensagem sem id ou remetente — ignorada')
    return
  }

  const userId = await acharUsuario(data)
  if (!userId) {
    console.log(`[comandos] ${comando} de remetente que não é usuário do app — ignorado`)
    return
  }

  // Só o nome do comando vai para o log: os argumentos são texto do usuário.
  await responderUmaVez(userId, chatId, mensagemId, nomeDoComando(textoRecebido), (refKey) =>
    montarResposta(comando, userId, argumentosDoComando(textoRecebido), refKey), TIPO_PRIVADO[comando])
}

/** Respostas que trazem texto pessoal ou dado de saúde: o log guarda só que saíram. */
const TIPO_PRIVADO: Partial<Record<Comando, string>> = {
  notas: 'resposta_notas',
  lembrar: 'resposta_lembrete',
  lembretes: 'resposta_lembrete',
  cancelar: 'resposta_lembrete',
  registrar: 'resposta_medida',
}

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

  const [rows]: any = await pool.query(
    `SELECT b.id AS bill_id, b.name, b.is_fixed, o.id, o.amount, o.amount_is_actual, o.paid_at,
            DATE_FORMAT(o.due_date, '%Y-%m-%d') AS due_date
       FROM notifications n
       JOIN bill_occurrences o ON o.id = n.bill_occurrence_id
       JOIN bills b ON b.id = o.bill_id
      WHERE b.user_id = ? AND n.waha_message_id LIKE ?
      LIMIT 1`,
    [userId, `%${idLembrete}`],
  )
  if (!rows.length) return
  const r = rows[0]
  const conta: ContaParaPagar = { billId: r.bill_id, nome: r.name, variavel: !r.is_fixed }
  const ocorrencia = {
    id: r.id,
    amount: Number(r.amount),
    amount_is_actual: Number(r.amount_is_actual) ? 1 : 0,
    paid_at: r.paid_at instanceof Date ? r.paid_at.toISOString() : (r.paid_at ?? null),
  }

  await responderUmaVez(userId, chatId, eventoId, 'reacao', async () => {
    if (ocorrencia.paid_at) return textoContaJaPaga(conta.nome, ocorrencia.paid_at)
    // Reagir não diz quanto veio: sem o valor real do mês, pede pelo /paguei.
    if (conta.variavel && !ocorrencia.amount_is_actual) {
      return textoVariavelSemValor(conta.nome, conta.nome, ocorrencia.amount)
    }
    return pagarOcorrencia(userId, conta, ocorrencia)
  })
}

/** Trava, monta a resposta, registra e envia: o mesmo caminho do comando e da reação. */
async function responderUmaVez(
  userId: string, chatId: string, mensagemId: string, nomeLog: string | null,
  montar: (refKey: string) => Promise<string>, tipo = 'resposta_comando',
): Promise<void> {
  // Id da mensagem pode passar dos 60 caracteres de ref_key; o hash cabe e
  // continua único por mensagem. A trava vem antes da resposta porque /gasto,
  // /marcar e /paguei gravam: reentrega do webhook não pode anotar o gasto duas vezes.
  const refKey = crypto.createHash('sha256').update(mensagemId).digest('hex').slice(0, 40)
  if (!await claimMessage(userId, 'command_reply', refKey)) {
    void registrarAtividade({ userId, kind: 'msg_enviada', status: 'ignorado', ref: tipo, error: 'trava já tomada' })
    return
  }

  let texto: string
  try {
    texto = await montar(refKey)
  } catch (err) {
    void registrarAtividade(eventoDeComando(userId, nomeLog, { erro: err }))
    // Nada foi gravado nem enviado: a reentrega pode tentar de novo.
    await releaseMessageClaim(userId, 'command_reply', refKey)
    throw err
  }
  // Um único evento por comando tratado: ok depois de montar a resposta.
  void registrarAtividade(eventoDeComando(userId, nomeLog))

  try {
    await sendTextToChat(chatId, texto, { userId, tipo })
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

async function montarResposta(comando: Comando, userId: string, args: string, refKey: string): Promise<string> {
  const hoje = formatDateSaoPaulo(new Date())
  switch (comando) {
    case 'contas':
      return textoContas(await contasDaSemana(userId, hoje), hoje)
    case 'carteira':
      return textoCarteira(await carteiraAgora(userId, hoje), hoje)
    case 'hoje':
      return textoHoje(await pollsDeHoje(userId, hoje))
    case 'gasto':
      return anotarGasto(userId, args, hoje, refKey)
    case 'resumo':
      return resumoDosGastos(userId, hoje)
    case 'marcar':
      return marcarItem(userId, args, hoje)
    case 'paguei':
      return marcarContaPaga(userId, args)
    case 'nota':
      return guardarNota(userId, args, refKey)
    case 'notas':
      return ultimasNotas(userId)
    case 'lembrar':
      return criarLembretePorMensagem(userId, args, refKey)
    case 'lembretes':
      return textoLembretes(await listarLembretes(userId), hoje)
    case 'cancelar':
      return cancelarPorMensagem(userId, args, hoje)
    case 'registrar':
      return registrarMedida(userId, args, hoje, refKey)
    case 'desfazer':
      return desfazerUltimaAcao(userId)
    case 'ajuda':
      return textoAjuda()
    case 'desconhecido':
      return textoAjuda(true)
  }
}

export async function contasDaSemana(userId: string, hoje: string): Promise<ContaAVencer[]> {
  const [rows]: any = await pool.query(
    `SELECT b.name, DATE_FORMAT(o.due_date, '%Y-%m-%d') AS due_date, o.amount, o.paid_at,
            (b.is_fixed = 0 AND o.amount_is_actual = 0) AS estimado
       FROM bill_occurrences o JOIN bills b ON b.id = o.bill_id
      WHERE b.user_id = ? AND b.is_active = 1 AND o.due_date BETWEEN ? AND ?
      ORDER BY o.due_date ASC`,
    [userId, hoje, somarDias(hoje, 7)],
  )
  return rows.map((r: any) => ({
    nome: r.name,
    vencimento: r.due_date,
    valor: Number(r.amount) || 0,
    estimado: Number(r.estimado) === 1,
    // O mysql2 devolve DATETIME como Date.
    pagaEm: r.paid_at instanceof Date ? r.paid_at.toISOString() : (r.paid_at ?? null),
  }))
}

async function carteiraAgora(userId: string, hoje: string) {
  const [ativos]: any = await pool.query(
    'SELECT id, ticker, kind, quantity, last_price FROM assets WHERE user_id = ? AND is_active = 1 AND quantity > 0',
    [userId],
  )

  // Cotação ao vivo (com o cache de 10 min das cotações); sem ela, o último
  // preço conhecido. Ativo sem nenhum dos dois fica fora e é avisado.
  const atuais: SnapshotDoDia[] = []
  let semCotacao = 0
  await Promise.all(
    ativos.map(async (a: any) => {
      const quote = await fetchQuote(a.ticker, a.kind)
      const price = quote ? quote.price : a.last_price === null ? null : Number(a.last_price)
      if (price === null || !(price > 0)) {
        semCotacao++
        return
      }
      atuais.push({ assetId: a.id, date: hoje, price, quantity: Number(a.quantity) })
    }),
  )
  const patrimonio = atuais.reduce((s, a) => s + a.price * a.quantity, 0)

  // Compara com o último snapshot antes de hoje: ontem num dia normal, sexta
  // numa segunda. O de hoje (se já saiu) não serve — seria comparar com a manhã.
  const [anteriores]: any = await pool.query(
    `SELECT asset_id, DATE_FORMAT(snapshot_date, '%Y-%m-%d') AS date, price, quantity
       FROM asset_snapshots
      WHERE user_id = ? AND snapshot_date = (
        SELECT MAX(snapshot_date) FROM asset_snapshots WHERE user_id = ? AND snapshot_date < ?
      )`,
    [userId, userId, hoje],
  )
  const base: SnapshotDoDia[] = anteriores.map((r: any) => ({
    assetId: r.asset_id,
    date: r.date,
    price: Number(r.price),
    quantity: Number(r.quantity),
  }))

  const variacao = base.length > 0 && atuais.length > 0 ? variacaoPeriodo([...base, ...atuais]) : null
  return { patrimonio, variacao, semCotacao }
}

async function pollsDeHoje(userId: string, hoje: string): Promise<PollDeHoje[]> {
  const [polls]: any = await pool.query(
    `SELECT p.checklist_id, c.name, p.selected_options, p.poll_items
       FROM checklist_daily_polls p JOIN checklists c ON c.id = p.checklist_id
      WHERE p.user_id = ? AND p.poll_date = ?
      ORDER BY c.name`,
    [userId, hoje],
  )
  if (polls.length === 0) return []

  const ids = polls.map((p: any) => p.checklist_id)
  const [itens]: any = await pool.query(
    `SELECT checklist_id, text FROM checklist_items
      WHERE checklist_id IN (${ids.map(() => '?').join(', ')})
      ORDER BY sort_order ASC`,
    ids,
  )

  return polls.map((p: any) => {
    const doPoll = p.poll_items == null ? null : lerListaJson(p.poll_items)
    return {
      nome: p.name || 'Checklist',
      // NULL = enquete antiga (todas as metas do checklist).
      itens: doPoll ?? itens.filter((i: any) => i.checklist_id === p.checklist_id).map((i: any) => i.text),
      marcados: lerListaJson(p.selected_options),
    }
  })
}

async function anotarGasto(userId: string, args: string, hoje: string, refKey: string): Promise<string> {
  const categorias = await carregarCategorias(userId)
  const gasto = parseGasto(args, categorias)
  if (!gasto) return textoUsoGasto()

  // A trava command_reply é liberada quando a resposta comprovadamente não
  // saiu, e aí o WAHA reentrega a mensagem. message_ref faz a reentrega
  // responder de novo sem anotar o gasto pela segunda vez.
  await pool.query(
    `INSERT INTO expenses (user_id, amount, description, category, spent_on, source, message_ref)
     VALUES (?, ?, ?, ?, ?, 'whatsapp', ?)
     ON DUPLICATE KEY UPDATE id = id`,
    [userId, gasto.valor, gasto.descricao, gasto.categoria, hoje, refKey],
  )
  const [[{ id }]]: any = await pool.query(
    'SELECT id FROM expenses WHERE user_id = ? AND message_ref = ?', [userId, refKey],
  )
  await guardarUltimaAcao(userId, { tipo: 'gasto', refId: id })

  const { total, situacao } = await gastosDoMes(userId, hoje)
  console.log(`[comandos] gasto de ${gasto.valor} anotado para ${userId}`)
  const [uso] = await usoDasCategorias(userId, hoje, gasto.categoria)
  return textoGastoAnotado(gasto, total, nomeCategoria(gasto.categoria, categorias), situacao, uso ? linhaDaCategoria(uso) : null)
}

async function somaDosGastos(userId: string, de: string, ate: string): Promise<number> {
  const [[{ total }]]: any = await pool.query(
    'SELECT COALESCE(SUM(amount), 0) AS total FROM expenses WHERE user_id = ? AND spent_on BETWEEN ? AND ?',
    [userId, de, ate],
  )
  return Number(total) || 0
}

/** Mês inteiro, como na página de Gastos: gasto com data futura já consome o limite. */
export async function gastosDoMes(
  userId: string, hoje: string,
): Promise<{ total: number; situacao: SituacaoDoLimite | null }> {
  const total = await somaDosGastos(userId, `${hoje.slice(0, 7)}-01`, ultimoDiaDoMes(hoje))
  const [[u]]: any = await pool.query('SELECT monthly_expense_budget_limit AS limite FROM users WHERE id = ?', [userId])
  // Limite zerado é o mesmo que não ter limite.
  const limite = Number(u?.limite) || 0
  return { total, situacao: limite > 0 ? situacaoDoLimite(total, limite, hoje) : null }
}

async function guardarNota(userId: string, args: string, refKey: string): Promise<string> {
  if (!args) return textoUsoNota()
  const v = validarNota(args)
  if ('erro' in v) return `${v.erro}.`
  // message_ref: a reentrega do webhook não guarda a mesma nota duas vezes.
  await pool.query(
    `INSERT INTO notes (user_id, text, source, message_ref) VALUES (?, ?, 'whatsapp', ?)
     ON DUPLICATE KEY UPDATE id = id`,
    [userId, v.texto, refKey],
  )
  const [[{ id }]]: any = await pool.query('SELECT id FROM notes WHERE user_id = ? AND message_ref = ?', [userId, refKey])
  await guardarUltimaAcao(userId, { tipo: 'nota', refId: id })
  // Sem repetir o texto: a resposta vai para o log de atividade.
  return '📓 Nota guardada. Mande /notas para ver as últimas.'
}

async function ultimasNotas(userId: string): Promise<string> {
  const [rows]: any = await pool.query(
    'SELECT text, created_at FROM notes WHERE user_id = ? ORDER BY created_at DESC, id LIMIT 5', [userId],
  )
  return textoNotas(rows)
}

async function criarLembretePorMensagem(userId: string, args: string, refKey: string): Promise<string> {
  const agora = agoraSaoPaulo()
  const lido = lerLembrete(args, agora)
  if ('erro' in lido) return textoErroLembrete(lido.erro)
  const id = await criarLembrete(userId, lido.lembrete, refKey)
  if (!id) return `Você já tem ${MAX_LEMBRETES} lembretes. Cancele algum com /cancelar antes de criar outro.`
  await guardarUltimaAcao(userId, { tipo: 'lembrar', refId: id })
  return textoLembreteCriado(lido.lembrete, agora.data)
}

/** Por número da lista ou por nome. */
async function cancelarPorMensagem(userId: string, args: string, hoje: string): Promise<string> {
  const lista = await listarLembretes(userId)
  if (!args || lista.length === 0) return textoLembretes(lista, hoje)
  const porNumero = /^\d{1,3}$/.test(args) ? lista[Number(args) - 1] : undefined
  const achados = porNumero ? [porNumero] : casarPorNome(lista, (l) => l.texto, args)
  if (achados.length === 0) return `Não achei esse lembrete.\n\n${textoLembretes(lista, hoje)}`
  if (achados.length > 1) return `Achei mais de um. Mande o número dele.\n\n${textoLembretes(lista, hoje)}`
  await cancelarLembrete(userId, achados[0].id)
  await guardarUltimaAcao(userId, { tipo: 'cancelar', refId: achados[0].id })
  return `🗑️ Cancelei: *${achados[0].texto}*\n\nErrou? Mande /desfazer.`
}

async function registrarMedida(userId: string, args: string, hoje: string, refKey: string): Promise<string> {
  const medidas = await carregarMedidas(userId)
  const desde = somarDias(hoje, -89)
  const lido = lerRegistro(args, medidas)
  if (!lido) {
    const series = await seriesDasMedidas(userId, medidas, desde, hoje)
    return textoMedidas(medidas.map((m) => linhaMedida(m, series.get(m.id) ?? [], hoje)))
  }

  const achadas = acharMedida(medidas, lido.termo)
  if (achadas.length > 1) return textoMedidaAmbigua(lido.termo, achadas)
  let medida = achadas[0]
  const pronta = medida ? null : medidaPronta(lido.termo)
  if (!medida) {
    if (!pronta || medidas.length >= MAX_MEDIDAS) return textoMedidaNaoEncontrada(lido.termo, medidas)
    medida = await criarMedida(userId, { ...pronta, meta: null })
  }

  // message_ref: a reentrega do webhook não soma o mesmo copo duas vezes.
  await pool.query(
    `INSERT INTO metric_entries (metric_id, user_id, value, entry_date, source, message_ref) VALUES (?, ?, ?, ?, 'whatsapp', ?)
     ON DUPLICATE KEY UPDATE id = id`,
    [medida.id, userId, lido.valor, hoje, refKey],
  )
  const [[{ id }]]: any = await pool.query('SELECT id FROM metric_entries WHERE user_id = ? AND message_ref = ?', [userId, refKey])
  await guardarUltimaAcao(userId, { tipo: 'medida', refId: id })
  const series = await seriesDasMedidas(userId, [medida], desde, hoje)
  return textoRegistrado(medida, series.get(medida.id) ?? [], hoje, !!pronta)
}

async function resumoDosGastos(userId: string, hoje: string): Promise<string> {
  const [[u]]: any = await pool.query(
    'SELECT weekend_expense_goal, weekend_goal_start_dow, weekend_goal_end_dow FROM users WHERE id = ?', [userId],
  )
  const bloco = blocoFimDeSemanaAtual(hoje, Number(u.weekend_goal_start_dow), Number(u.weekend_goal_end_dow))
  const { total, situacao } = await gastosDoMes(userId, hoje)
  return textoResumo({
    hoje: await somaDosGastos(userId, hoje, hoje),
    mes: total,
    situacao,
    fimDeSemana: {
      ...bloco,
      total: await somaDosGastos(userId, bloco.inicio, bloco.fim),
      meta: u.weekend_expense_goal == null ? null : Number(u.weekend_expense_goal),
    },
  })
}

async function marcarItem(userId: string, args: string, hoje: string): Promise<string> {
  if (!args) return textoUsoMarcar()

  const [rows]: any = await pool.query(
    `SELECT p.id, p.checklist_id, c.name, p.selected_options, p.command_marked, p.total_count, p.poll_items
       FROM checklist_daily_polls p JOIN checklists c ON c.id = p.checklist_id
      WHERE p.user_id = ? AND p.poll_date = ?
      ORDER BY c.name`,
    [userId, hoje],
  )
  if (rows.length === 0) return '✅ Nenhum checklist enviado hoje ainda.'

  const ids = rows.map((r: any) => r.checklist_id)
  const [itens]: any = await pool.query(
    `SELECT checklist_id, text FROM checklist_items
      WHERE checklist_id IN (${ids.map(() => '?').join(', ')})
      ORDER BY sort_order ASC`,
    ids,
  )

  const polls: PollParaMarcar[] = rows.map((r: any) => {
    const doPoll = r.poll_items == null ? null : lerListaJson(r.poll_items)
    return {
      pollId: r.id,
      nome: r.name || 'Checklist',
      // NULL = enquete antiga (todas as metas do checklist).
      itens: doPoll ?? itens.filter((i: any) => i.checklist_id === r.checklist_id).map((i: any) => i.text),
      marcados: lerListaJson(r.selected_options),
    }
  })

  const achado = acharItem(polls, args)
  if (achado.tipo === 'nenhum') return textoItemNaoEncontrado(args, polls)
  if (achado.tipo === 'varios') return textoItemAmbiguo(args, achado.opcoes)
  if (achado.jaMarcado) return textoJaMarcado(achado.item, achado.nome)

  const row = rows.find((r: any) => r.id === achado.pollId)
  const poll = polls.find((p) => p.pollId === achado.pollId)!
  const viaComando = [...lerListaJson(row.command_marked), achado.item]
  const marcados = unirMarcados(poll.marcados, viaComando, poll.itens)
  const total = row.total_count || poll.itens.length || 1
  const pct = Math.round((marcados.length / total) * 10000) / 100

  await pool.query(
    `UPDATE checklist_daily_polls
        SET selected_options = ?, command_marked = ?, completed_count = ?, completion_pct = ?, status = ?
      WHERE id = ?`,
    [
      JSON.stringify(marcados),
      JSON.stringify(viaComando),
      marcados.length,
      Math.min(pct, 100),
      marcados.length >= total ? 'completed' : 'sent',
      achado.pollId,
    ],
  )
  await guardarUltimaAcao(userId, { tipo: 'marcar', refId: achado.pollId, meta: { item: achado.item } })
  console.log(`[comandos] item marcado por mensagem para ${userId}`)
  return textoMarcado(achado.item, achado.nome, marcados.length, total)
}

async function marcarContaPaga(userId: string, args: string): Promise<string> {
  const [rows]: any = await pool.query(
    'SELECT id, name, is_fixed FROM bills WHERE user_id = ? AND is_active = 1 ORDER BY name',
    [userId],
  )
  const contas: ContaParaPagar[] = rows.map((r: any) => ({ billId: r.id, nome: r.name, variavel: !r.is_fixed }))

  const pedido = parsePaguei(args, contas.map((c) => c.nome))
  if (!pedido) return textoUsoPaguei()

  const achada = acharConta(contas, pedido.termo)
  if (achada.tipo === 'nenhum') return textoContaNaoEncontrada(pedido.termo)
  if (achada.tipo === 'varios') return textoContaAmbigua(pedido.termo, achada.opcoes)

  const { conta } = achada
  const ocorrencia = await ocorrenciaAtualDaConta(conta.billId)
  if (!ocorrencia) return textoContaSemVencimento(conta.nome)
  // Marcar de novo não dá erro e mantém a data: a resposta avisa em vez de
  // fingir que pagou agora.
  if (ocorrencia.paid_at) return textoContaJaPaga(conta.nome, ocorrencia.paid_at)
  if (conta.variavel && pedido.valor === null) {
    return textoVariavelSemValor(conta.nome, pedido.termo, ocorrencia.amount)
  }

  return pagarOcorrencia(userId, conta, ocorrencia, conta.variavel ? pedido.valor : undefined)
}

/** Marca o vencimento, guarda para o /desfazer e devolve a resposta. */
async function pagarOcorrencia(
  userId: string, conta: ContaParaPagar,
  ocorrencia: Pick<OcorrenciaPaga, 'id' | 'amount' | 'amount_is_actual'>, valor?: number | null,
): Promise<string> {
  const [[antes]]: any = await pool.query('SELECT is_active FROM bills WHERE id = ?', [conta.billId])
  const ativaAntes = !!Number(antes?.is_active)

  // A trava command_reply já foi tomada antes daqui: se a gravação falhar, o
  // erro sobe e handleIncomingMessage a libera para a reentrega tentar de novo.
  try {
    const paga = await marcarPaga(ocorrencia.id, 'whatsapp', valor)
    const [[{ is_active }]]: any = await pool.query('SELECT is_active FROM bills WHERE id = ?', [conta.billId])
    await guardarUltimaAcao(userId, {
      tipo: 'paguei',
      refId: ocorrencia.id,
      meta: {
        valorAntes: ocorrencia.amount,
        realAntes: ocorrencia.amount_is_actual,
        valorPago: paga.amount,
        encerrou: ativaAntes && !Number(is_active),
      },
    })
    console.log(`[comandos] conta marcada como paga por mensagem para ${userId}`)
    const variacao = conta.variavel ? await variacaoDaConta(ocorrencia.id) : null
    return textoContaPaga(conta.nome, paga.amount, paga.due_date) + (variacao ? `\n${linhaVariacao(variacao)}` : '')
  } catch (err) {
    // Entre a busca e a gravação a ocorrência pode ter sumido (conta editada)
    // ou outra ocorrência do mesmo mês foi paga (app em paralelo).
    if (err instanceof ErroPagamento && err.codigo === 'nao_encontrada') return textoContaSemVencimento(conta.nome)
    if (err instanceof ErroPagamento && err.codigo === 'ja_paga_no_mes') {
      const atual = await ocorrenciaAtualDaConta(conta.billId)
      if (atual?.paid_at) return textoContaJaPaga(conta.nome, atual.paid_at)
      return `${conta.nome} já foi paga neste mês.`
    }
    throw err
  }
}
