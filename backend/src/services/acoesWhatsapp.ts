import crypto from 'crypto'
import pool from '../db'
import { variacaoPeriodo, SnapshotDoDia } from './benchmarkMath'
import { ErroPagamento, OcorrenciaPaga, marcarPaga, ocorrenciaAtualDaConta } from './billPayment'
import { diaDosChecklists, marcarNoDia } from './checklistDia'
import { linhaMedida, lerRegistro, acharMedida, medidaPronta, MAX_MEDIDAS, textoMedidaAmbigua, textoMedidaNaoEncontrada, textoMedidas, textoRegistrado } from './medidas'
import { carregarMedidas, criarMedida, seriesDasMedidas } from './medidaStore'
import { textoNotas, textoUsoNota, validarNota } from './notas'
import { SituacaoDoLimite, blocoFimDeSemanaAtual, situacaoDoLimite } from './orcamentoGastos'
import { COM_DONO, contaVisivel, nomeDaConta } from './contaVisivel'
import { mesPorExtenso, somarDias, ultimoDiaDoMes } from './datas'
import { AcaoSimples } from './desfazer'
import { criarNota } from './diario'
import { CategoriaDoUsuario, nomeCategoria } from './expenseCategories'
import { LembreteLido } from './lembreteTexto'
import {
  MAX_LEMBRETES_ATIVOS, cancelarLembrete, contarLembretesAtivos, criarLembrete, lembretesAtivos, textoLembreteCriado, textoErroLembrete, textoLembretes,
} from './lembretes'
import { linhaCategoriaNoGasto } from './orcamentoCategoria'
import { marcarComoAvisado, situacaoDaCategoria } from './orcamentoCategoriaStore'
import { fetchQuote } from './quotes'
import { rendaFixaHoje } from './rendaFixaStore'
import { variacaoDaOcorrencia } from './variacaoContaStore'
import {
  ContaAVencer,
  ContaParaPagar,
  PagamentoDigitado,
  PollParaMarcar,
  acharConta,
  acharItem,
  casarPorNome,
  formatBRL,
  linhaVariacao,
  linhasDoMes,
  rotuloDia,
  textoResumo,
  RODAPE_DESFAZER,
  textoCarteira,
  textoContaAmbigua,
  textoContaJaPaga,
  textoContaNaoEncontrada,
  textoContaPaga,
  textoContaSemVencimento,
  textoContas,
  textoGastosAnotados,
  textoHoje,
  textoItemAmbiguo,
  textoItemNaoEncontrado,
  textoJaMarcado,
  textoMarcado,
  textoNotaGuardada,
  textoVariavelSemValor,
} from './whatsappCommands'

/**
 * O que o WhatsApp faz com um pedido já lido, venha ele de um comando ou do
 * assistente: consulta ou grava, e devolve o texto da resposta. Ler o pedido
 * fica em whatsappCommands.ts (barra) e assistente.ts (frase solta e foto).
 */
export interface Resultado {
  texto: string
  /** O que o /desfazer reverte; ausente quando nada foi gravado. */
  acoes?: AcaoSimples[]
}

/**
 * Referência de cada gravação de uma mensagem. A coluna tem 40 caracteres e é
 * única por usuário e tabela: é ela que impede a reentrega de gravar de novo.
 */
export const refDaAcao = (refKey: string, i: number): string =>
  i === 0 ? refKey : crypto.createHash('sha256').update(`${refKey}:${i}`).digest('hex').slice(0, 40)

// ─── Consultas ─────────────────────────────────────────────────────────────

export async function contasDaSemana(userId: string, hoje: string): Promise<ContaAVencer[]> {
  const [rows]: any = await pool.query(
    `SELECT ${nomeDaConta()} AS name, DATE_FORMAT(o.due_date, '%Y-%m-%d') AS due_date, o.amount, o.paid_at,
            (b.is_fixed = 0 AND o.amount_is_actual = 0) AS estimado
       FROM bill_occurrences o JOIN bills b ON b.id = o.bill_id ${COM_DONO}
      WHERE ${contaVisivel()} AND b.is_active = 1 AND o.due_date BETWEEN ? AND ?
      ORDER BY o.due_date ASC`,
    [userId, userId, userId, hoje, somarDias(hoje, 7)],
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

export const verContas = async (userId: string, hoje: string): Promise<string> =>
  textoContas(await contasDaSemana(userId, hoje), hoje)

export const verHoje = async (userId: string, hoje: string): Promise<string> =>
  textoHoje(await diaDosChecklists(userId, hoje))

export const verLembretes = async (userId: string): Promise<string> =>
  textoLembretes(await lembretesAtivos(userId), new Date())

export async function verCarteira(userId: string, hoje: string): Promise<string> {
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
  return textoCarteira({ patrimonio, variacao, semCotacao, rendaFixa: (await rendaFixaHoje(userId)).valor }, hoje)
}

export async function verNotas(userId: string): Promise<string> {
  const [rows]: any = await pool.query('SELECT text, created_at FROM notes WHERE user_id = ? ORDER BY created_at DESC, id LIMIT 5', [userId])
  return textoNotas(rows)
}

async function somaDosGastos(userId: string, de: string, ate: string): Promise<number> {
  const [[{ total }]]: any = await pool.query(
    'SELECT COALESCE(SUM(amount), 0) AS total FROM expenses WHERE user_id = ? AND spent_on BETWEEN ? AND ?',
    [userId, de, ate],
  )
  return Number(total) || 0
}

/** Mês inteiro, como na página de Gastos: gasto com data futura já consome o limite. */
async function gastosDoMes(userId: string, hoje: string): Promise<{ total: number; situacao: SituacaoDoLimite | null }> {
  const mes = hoje.slice(0, 7)
  const total = await somaDosGastos(userId, `${mes}-01`, ultimoDiaDoMes(mes))
  const [[u]]: any = await pool.query('SELECT monthly_expense_budget_limit AS limite FROM users WHERE id = ?', [userId])
  // Limite zerado é o mesmo que não ter limite.
  const limite = Number(u?.limite) || 0
  return { total, situacao: limite > 0 ? situacaoDoLimite(total, limite, hoje) : null }
}

export async function verResumo(userId: string, hoje: string): Promise<string> {
  const [[u]]: any = await pool.query(
    'SELECT weekend_expense_goal, weekend_goal_start_dow, weekend_goal_end_dow FROM users WHERE id = ?', [userId])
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

// ─── Gastos ────────────────────────────────────────────────────────────────

export interface NovoGasto {
  valor: number
  descricao: string
  /** Chave da categoria. */
  categoria: string
  /** 'YYYY-MM-DD'. */
  data: string
}

/** `titulo` troca o "Anotado:" da resposta quando é um gasto só (ex.: lido de uma foto). */
export async function anotarGastos(
  userId: string, gastos: NovoGasto[], categorias: CategoriaDoUsuario[], hoje: string, refKey: string, titulo?: string,
): Promise<Resultado> {
  // A trava command_reply é liberada quando a resposta comprovadamente não
  // saiu, e aí o WAHA reentrega a mensagem. message_ref faz a reentrega
  // responder de novo sem anotar o gasto pela segunda vez.
  await pool.query(
    `INSERT INTO expenses (user_id, amount, description, category, spent_on, source, message_ref) VALUES ?
     ON DUPLICATE KEY UPDATE id = id`,
    [gastos.map((g, i) => [userId, g.valor, g.descricao, g.categoria, g.data, 'whatsapp', refDaAcao(refKey, i)])],
  )
  console.log(`[comandos] ${gastos.length} gasto(s) anotado(s) para ${userId}`)

  const refs = gastos.map((_, i) => refDaAcao(refKey, i))
  const [gravados]: any = await pool.query('SELECT id, message_ref FROM expenses WHERE user_id = ? AND message_ref IN (?)', [userId, refs])
  const idDe = new Map<string, string>(gravados.map((g: any) => [g.message_ref, g.id]))

  const mesAtual = hoje.slice(0, 7)
  const resumo: string[] = []
  for (const mes of new Set(gastos.map((g) => g.data.slice(0, 7)))) {
    const atual = mes === mesAtual
    for (const categoria of new Set(gastos.filter((g) => g.data.startsWith(mes)).map((g) => g.categoria))) {
      const { total, orcamento } = await situacaoDaCategoria(userId, categoria, mes)
      // A resposta já mostra o aviso de 80%/100%: o agendador não precisa repetir.
      if (orcamento) await marcarComoAvisado(userId, mes, orcamento)
      resumo.push(linhaCategoriaNoGasto(nomeCategoria(categoria, categorias), total, orcamento, atual ? undefined : `em ${mesPorExtenso(mes, hoje)}`))
    }
    if (atual) {
      const { total, situacao } = await gastosDoMes(userId, hoje)
      resumo.push(linhasDoMes(total, situacao))
    } else {
      resumo.push(`Gastos de ${mesPorExtenso(mes, hoje)}: ${formatBRL(await somaDosGastos(userId, `${mes}-01`, ultimoDiaDoMes(mes)))}`)
    }
  }

  return {
    texto: textoGastosAnotados(
      gastos.map((g) => ({
        descricao: g.descricao,
        valor: g.valor,
        categoria: nomeCategoria(g.categoria, categorias),
        dia: g.data === hoje ? undefined : rotuloDia(g.data, hoje),
      })),
      resumo,
      titulo,
    ),
    acoes: refs.flatMap((ref) => (idDe.has(ref) ? [{ tipo: 'gasto' as const, refId: idDe.get(ref)! }] : [])),
  }
}

// ─── Lembretes e diário ────────────────────────────────────────────────────

export async function guardarLembrete(userId: string, lido: LembreteLido, ref: string): Promise<Resultado> {
  if (!lido.ok) {
    return {
      texto: textoErroLembrete(lido.motivo, lido.texto),
    }
  }
  if (await contarLembretesAtivos(userId) >= MAX_LEMBRETES_ATIVOS) {
    return { texto: `Você já tem ${MAX_LEMBRETES_ATIVOS} lembretes. Cancele algum com /cancelar antes de criar outro.` }
  }
  const id = await criarLembrete(userId, lido, ref)
  return { texto: textoLembreteCriado(lido, new Date()), acoes: [{ tipo: 'lembrar', refId: id }] }
}

/** Por número da lista ou por nome. */
export async function cancelarPorMensagem(userId: string, args: string): Promise<Resultado> {
  const lista = await lembretesAtivos(userId)
  const texto = textoLembretes(lista, new Date())
  if (!args || lista.length === 0) return { texto }
  const porNumero = /^\d{1,3}$/.test(args) ? lista[Number(args) - 1] : undefined
  const achados = porNumero ? [porNumero] : casarPorNome(lista, (l) => l.texto, args)
  if (achados.length === 0) return { texto: `Não achei esse lembrete.\n\n${texto}` }
  if (achados.length > 1) return { texto: `Achei mais de um. Mande o número dele.\n\n${texto}` }
  await cancelarLembrete(userId, achados[0].id)
  return { texto: `🗑️ Cancelei: *${achados[0].texto}*${RODAPE_DESFAZER}`, acoes: [{ tipo: 'cancelar', refId: achados[0].id }] }
}

export async function guardarNota(userId: string, texto: string, hoje: string, ref: string): Promise<Resultado> {
  if (!texto) return { texto: textoUsoNota() }
  const v = validarNota(texto)
  if ('erro' in v) return { texto: `${v.erro}.` }
  const id = await criarNota(userId, v.texto, hoje, ref)
  return { texto: textoNotaGuardada(), acoes: [{ tipo: 'nota', refId: id }] }
}

// ─── Medidas ───────────────────────────────────────────────────────────────

/** "/registrar água 500"; sem um registro legível, mostra as medidas que a pessoa tem. */
export async function registrarMedida(userId: string, args: string, hoje: string, ref: string): Promise<Resultado> {
  const medidas = await carregarMedidas(userId)
  const desde = somarDias(hoje, -89)
  const lido = lerRegistro(args, medidas)
  if (!lido) {
    const series = await seriesDasMedidas(userId, medidas, desde, hoje)
    return { texto: textoMedidas(medidas.map((m) => linhaMedida(m, series.get(m.id) ?? [], hoje))) }
  }

  const achadas = acharMedida(medidas, lido.termo)
  if (achadas.length > 1) return { texto: textoMedidaAmbigua(lido.termo, achadas) }
  let medida = achadas[0]
  const pronta = medida ? null : medidaPronta(lido.termo)
  if (!medida) {
    if (!pronta || medidas.length >= MAX_MEDIDAS) return { texto: textoMedidaNaoEncontrada(lido.termo, medidas) }
    medida = await criarMedida(userId, { ...pronta, meta: null })
  }

  // message_ref: a reentrega do webhook não soma o mesmo copo duas vezes.
  await pool.query(
    `INSERT INTO metric_entries (metric_id, user_id, value, entry_date, source, message_ref) VALUES (?, ?, ?, ?, 'whatsapp', ?)
     ON DUPLICATE KEY UPDATE id = id`,
    [medida.id, userId, lido.valor, hoje, ref],
  )
  const [[{ id }]]: any = await pool.query('SELECT id FROM metric_entries WHERE user_id = ? AND message_ref = ?', [userId, ref])
  const series = await seriesDasMedidas(userId, [medida], desde, hoje)
  return { texto: textoRegistrado(medida, series.get(medida.id) ?? [], hoje, !!pronta), acoes: [{ tipo: 'medida', refId: id }] }
}

// ─── Checklists ────────────────────────────────────────────────────────────

/** Metas de hoje, com as de horário que ainda não chegou: dá para adiantar. */
export async function metasDeHoje(userId: string, hoje: string): Promise<PollParaMarcar[]> {
  return (await diaDosChecklists(userId, hoje)).map((d) => ({ ...d, itens: [...d.itens, ...d.naoEnviadas] }))
}

export async function marcarItem(userId: string, termo: string, hoje: string): Promise<Resultado> {
  const polls = await metasDeHoje(userId, hoje)
  if (polls.length === 0) return { texto: '✅ Nenhum checklist enviado hoje ainda.' }

  const achado = acharItem(polls, termo)
  if (achado.tipo === 'nenhum') return { texto: textoItemNaoEncontrado(termo, polls) }
  if (achado.tipo === 'varios') return { texto: textoItemAmbiguo(termo, achado.opcoes) }
  if (achado.jaMarcado) return { texto: textoJaMarcado(achado.item, achado.nome) }

  const dia = await marcarNoDia(achado.pollId, achado.item)
  console.log(`[comandos] item marcado por mensagem para ${userId}`)
  return {
    texto: textoMarcado(achado.item, achado.nome, dia.completed_count, dia.total_count),
    acoes: [{ tipo: 'marcar', refId: achado.pollId, meta: { item: achado.item } }],
  }
}

// ─── Contas ────────────────────────────────────────────────────────────────

/** Contas ativas que a pessoa vê. A de outra pessoa do grupo vem como "Luz de Rafa". */
export async function contasParaPagar(userId: string): Promise<ContaParaPagar[]> {
  const [rows]: any = await pool.query(
    `SELECT b.id, ${nomeDaConta()} AS name, b.is_fixed FROM bills b ${COM_DONO}
      WHERE ${contaVisivel()} AND b.is_active = 1 ORDER BY b.name`,
    [userId, userId, userId],
  )
  return rows.map((r: any) => ({ billId: r.id, nome: r.name, variavel: !r.is_fixed }))
}

export async function pagarConta(userId: string, contas: ContaParaPagar[], pedido: PagamentoDigitado): Promise<Resultado> {
  const achada = acharConta(contas, pedido.termo)
  if (achada.tipo === 'nenhum') return { texto: textoContaNaoEncontrada(pedido.termo) }
  if (achada.tipo === 'varios') return { texto: textoContaAmbigua(pedido.termo, achada.opcoes) }

  const { conta } = achada
  const ocorrencia = await ocorrenciaAtualDaConta(conta.billId, userId)
  if (!ocorrencia) return { texto: textoContaSemVencimento(conta.nome) }
  // Marcar de novo não dá erro e mantém a data: a resposta avisa em vez de
  // fingir que pagou agora.
  if (ocorrencia.paid_at) return { texto: textoContaJaPaga(conta.nome, ocorrencia.paid_at, ocorrencia.paid_by_name) }
  if (conta.variavel && pedido.valor === null) {
    return { texto: textoVariavelSemValor(conta.nome, pedido.termo, ocorrencia.amount) }
  }

  return pagarOcorrencia(userId, conta, ocorrencia, conta.variavel ? pedido.valor : undefined)
}

/** Marca o vencimento e monta a resposta: o fim do /paguei e o da reação no lembrete. */
export async function pagarOcorrencia(
  userId: string, conta: ContaParaPagar, ocorrencia: Pick<OcorrenciaPaga, 'id' | 'amount' | 'amount_is_actual'>, valor?: number | null,
): Promise<Resultado> {
  const contaAtiva = async (): Promise<boolean> => {
    const [[b]]: any = await pool.query('SELECT is_active FROM bills WHERE id = ?', [conta.billId])
    return !!Number(b?.is_active)
  }
  const ativaAntes = await contaAtiva()

  // A trava command_reply já foi tomada antes daqui: se a gravação falhar, o
  // erro sobe e handleIncomingMessage a libera para a reentrega tentar de novo.
  try {
    const paga = await marcarPaga(ocorrencia.id, userId, 'whatsapp', valor)
    console.log(`[comandos] conta marcada como paga por mensagem para ${userId}`)
    const variacao = await variacaoDaOcorrencia(paga.id, userId)
    return {
      texto: textoContaPaga(conta.nome, paga.amount, paga.due_date) + (variacao ? `\n${linhaVariacao(variacao)}` : ''),
      acoes: [{
        tipo: 'paguei',
        refId: ocorrencia.id,
        meta: {
          valorAntes: ocorrencia.amount,
          realAntes: ocorrencia.amount_is_actual,
          valorPago: paga.amount,
          encerrou: ativaAntes && !await contaAtiva(),
        },
      }],
    }
  } catch (err) {
    // Entre a busca e a gravação a ocorrência pode ter sumido (conta editada)
    // ou outra ocorrência do mesmo mês foi paga (app em paralelo).
    if (err instanceof ErroPagamento && err.codigo === 'nao_encontrada') return { texto: textoContaSemVencimento(conta.nome) }
    if (err instanceof ErroPagamento && err.codigo === 'ja_paga_no_mes') {
      const atual = await ocorrenciaAtualDaConta(conta.billId, userId)
      return { texto: atual?.paid_at ? textoContaJaPaga(conta.nome, atual.paid_at, atual.paid_by_name) : `${conta.nome} já foi paga neste mês.` }
    }
    throw err
  }
}
