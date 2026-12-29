import pool from '../db'
import {
  Resultado,
  anotarGastos,
  contasParaPagar,
  guardarLembrete,
  guardarNota,
  marcarItem,
  metasDeHoje,
  pagarConta,
  refDaAcao,
  verCarteira,
  verContas,
  verHoje,
  verLembretes,
} from './acoesWhatsapp'
import {
  AcaoLida,
  MAX_TEXTO,
  MensagemLivre,
  SISTEMA_FOTO,
  SISTEMA_TEXTO,
  contaCitada,
  ehSaudacao,
  entradaDaFoto,
  entradaDoTexto,
  gastoLido,
  lembreteDaAcao,
  mesLido,
  periodoLido,
  respostaDaFoto,
  respostaDoTexto,
  rotuloPeriodo,
  textoApresentacao,
  textoConsultaDeGastos,
  textoCupomSemTotal,
  textoFalha,
  textoFotoNaoBaixou,
  textoFotoSemComprovante,
  textoLimiteDoDia,
  textoMensagemLonga,
  textoRestoSemEntender,
  textoSaldo,
  textoSemEntender,
  textoSemValor,
  tipoDaImagem,
  valorLido,
} from './assistente'
import { ErroClaude, assistenteDisponivel, perguntar } from './claude'
import { relogioSP } from './datas'
import { desfazerUltima } from './desfazer'
import { CategoriaDoUsuario, acharCategoria, nomeCategoria } from './expenseCategories'
import { carregarCategorias } from './expenseCategoryStore'
import { saldoDoMes } from './planejamentoStore'
import { wahaClient } from './waha'
import { juntarRespostas, textoAjuda, textoUsoPaguei } from './whatsappCommands'

/** Assistente do WhatsApp, parte com banco e rede. As regras e os textos ficam em assistente.ts. */

/** Mensagens lidas por dia para cada pessoa: cada uma é uma chamada paga. */
const limiteDoDia = (): number => Number(process.env.ASSISTENTE_LIMITE_DIA) || 30

export async function assistenteLigado(userId: string): Promise<boolean> {
  const [[u]]: any = await pool.query('SELECT assistant_enabled FROM users WHERE id = ?', [userId])
  return !!u?.assistant_enabled
}

export const ligarAssistente = (userId: string, ligado: boolean): Promise<unknown> =>
  pool.query('UPDATE users SET assistant_enabled = ? WHERE id = ?', [ligado, userId])

export async function situacaoDoAssistente(userId: string) {
  const [[u]]: any = await pool.query(
    `SELECT assistant_enabled, IF(assistant_day = ?, assistant_calls, 0) AS usadas FROM users WHERE id = ?`,
    [relogioSP(new Date()).data, userId],
  )
  return { disponivel: assistenteDisponivel(), ligado: !!u?.assistant_enabled, usadas: Number(u?.usadas ?? 0), limite: limiteDoDia() }
}

/** Conta a leitura no limite do dia, num comando só para duas mensagens juntas não passarem dele; false se já acabou. */
async function reservarLeitura(userId: string, hoje: string): Promise<boolean> {
  const [r]: any = await pool.query(
    `UPDATE users SET assistant_calls = IF(assistant_day <=> ?, assistant_calls, 0) + 1, assistant_day = ?
      WHERE id = ? AND NOT (assistant_day <=> ? AND assistant_calls >= ?)`,
    [hoje, hoje, userId, hoje, limiteDoDia()],
  )
  return r.affectedRows > 0
}

/** null = não há o que responder. `erro` vai para o log quando a API falhou e a resposta é só um aviso. */
export async function atenderMensagemLivre(
  userId: string, msg: MensagemLivre, refKey: string,
): Promise<(Resultado & { erro?: ErroClaude }) | null> {
  const agora = new Date()
  const hoje = relogioSP(agora).data

  let ler: () => Promise<Resultado | null>
  if (msg.tipo === 'foto') {
    const foto = msg.caminho ? await baixarFoto(msg.caminho) : null
    if (!foto) return { texto: textoFotoNaoBaixou() }
    ler = () => atenderFoto(userId, foto, msg.legenda, hoje, refKey)
  } else {
    if (ehSaudacao(msg.texto)) return { texto: textoApresentacao() }
    if (msg.texto.length > MAX_TEXTO) return { texto: textoMensagemLonga() }
    ler = () => atenderTexto(userId, msg.texto, msg.citado, agora, refKey)
  }

  if (!await reservarLeitura(userId, hoje)) return { texto: textoLimiteDoDia(limiteDoDia()) }
  try {
    return await ler()
  } catch (err) {
    if (!(err instanceof ErroClaude)) throw err
    console.error('[assistente] API do Claude:', err.message)
    return { texto: textoFalha(), erro: err }
  }
}

// ─── Foto ──────────────────────────────────────────────────────────────────

interface Foto {
  tipo: 'image/jpeg' | 'image/png'
  base64: string
}

/** Foto da mensagem, buscada no WAHA e usada só na memória; null se não veio ou não é JPEG/PNG. */
async function baixarFoto(caminho: string): Promise<Foto | null> {
  try {
    const { data } = await wahaClient().get(caminho, { responseType: 'arraybuffer', maxContentLength: 5 * 1024 * 1024 })
    const bytes = Buffer.from(data)
    const tipo = tipoDaImagem(bytes)
    return tipo && { tipo, base64: bytes.toString('base64') }
  } catch (err: any) {
    console.error('[assistente] a foto não baixou do WAHA:', err.message)
    return null
  }
}

async function atenderFoto(userId: string, foto: Foto, legenda: string, hoje: string, refKey: string): Promise<Resultado> {
  const categorias = await carregarCategorias(userId)
  const lida = await perguntar({
    sistema: SISTEMA_FOTO,
    mensagem: [
      { type: 'image', source: { type: 'base64', media_type: foto.tipo, data: foto.base64 } },
      { type: 'text', text: entradaDaFoto({ legenda, hoje, categorias }) },
    ],
    formato: respostaDaFoto,
    esforco: 'medium',
  })
  if (!lida.comprovante) return { texto: textoFotoSemComprovante() }
  const gasto = gastoLido({ ...lida, valor: lida.total }, categorias, hoje)
  return gasto ? anotarGastos(userId, [gasto], categorias, hoje, refKey, '🧾 Li e anotei:') : { texto: textoCupomSemTotal() }
}

// ─── Texto ─────────────────────────────────────────────────────────────────

async function atenderTexto(userId: string, texto: string, citado: string | null, agora: Date, refKey: string): Promise<Resultado | null> {
  const hoje = relogioSP(agora).data
  const [categorias, contas, polls] = await Promise.all([
    carregarCategorias(userId), contasParaPagar(userId), metasDeHoje(userId, hoje),
  ])
  const nomes = contas.map((c) => c.nome)
  const { acoes } = await perguntar({
    sistema: SISTEMA_TEXTO,
    mensagem: entradaDoTexto({
      texto, agora, categorias, contas: nomes, metas: polls.flatMap((p) => p.itens), citada: contaCitada(citado, nomes),
    }),
    formato: respostaDoTexto,
    esforco: 'low',
  })

  const pedidos = acoes.filter((a) => a.tipo !== 'so_reagiu' && a.tipo !== 'nao_entendi')
  const naoEntendi = acoes.some((a) => a.tipo === 'nao_entendi')
  if (pedidos.length === 0) return acoes.length > 0 && !naoEntendi ? null : { texto: textoSemEntender() }

  // Os gastos viram uma resposta só; o resto é feito na ordem em que foi pedido.
  const feitos: Resultado[] = []
  const lidos = pedidos.filter((a) => a.tipo === 'gasto').map((a) => ({ a, gasto: gastoLido(a, categorias, hoje) }))
  const gastos = lidos.flatMap((l) => l.gasto ?? [])
  if (gastos.length > 0) feitos.push(await anotarGastos(userId, gastos, categorias, hoje, refKey))
  const semValor = lidos.filter((l) => !l.gasto).map((l) => l.a.descricao)
  if (semValor.length > 0) feitos.push({ texto: textoSemValor(semValor) })

  for (const [i, a] of pedidos.entries()) {
    const ref = refDaAcao(refKey, i)
    switch (a.tipo) {
      case 'pagar_conta':
        feitos.push(a.conta ? await pagarConta(userId, contas, { termo: a.conta, valor: valorLido(a.valor) }) : { texto: textoUsoPaguei() })
        break
      case 'marcar_meta':
        feitos.push(await marcarItem(userId, a.meta, hoje))
        break
      case 'lembrete':
        feitos.push(await guardarLembrete(userId, lembreteDaAcao(a, agora), ref))
        break
      case 'nota':
        feitos.push(await guardarNota(userId, a.texto, hoje, ref))
        break
      case 'ver':
        feitos.push({ texto: await VER[a.o_que](userId, hoje) })
        break
      case 'consultar_gastos':
        feitos.push({ texto: await consultarGastos(userId, a, categorias, hoje) })
        break
      case 'consultar_saldo':
        feitos.push({ texto: textoSaldo(await saldoDoMes(userId, mesLido(a.mes, hoje)), hoje) })
        break
      case 'desfazer':
        feitos.push({ texto: await desfazerUltima(userId) })
    }
  }
  if (naoEntendi) feitos.push({ texto: textoRestoSemEntender() })

  const gravadas = feitos.flatMap((f) => f.acoes ?? [])
  return { texto: juntarRespostas(feitos.map((f) => f.texto), gravadas.length > 0), acoes: gravadas }
}

const VER: Record<Extract<AcaoLida, { tipo: 'ver' }>['o_que'], (userId: string, hoje: string) => Promise<string>> = {
  contas: verContas,
  carteira: verCarteira,
  metas: verHoje,
  lembretes: verLembretes,
  ajuda: async () => textoAjuda(false, true),
}

async function consultarGastos(
  userId: string, a: Extract<AcaoLida, { tipo: 'consultar_gastos' }>, categorias: CategoriaDoUsuario[], hoje: string,
): Promise<string> {
  const { de, ate } = periodoLido(a.de, a.ate, hoje)
  const categoria = acharCategoria(a.categoria, categorias)
  const termo = a.termo?.replace(/\s+/g, ' ').trim().slice(0, 60)
  const [rows]: any = await pool.query(
    `SELECT description, amount, category, DATE_FORMAT(spent_on, '%Y-%m-%d') AS dia FROM expenses
      WHERE user_id = ? AND spent_on BETWEEN ? AND ?
        ${categoria ? 'AND category = ?' : ''} ${termo ? 'AND description LIKE ?' : ''}`,
    [userId, de, ate, ...(categoria ? [categoria.key] : []), ...(termo ? [`%${termo.replace(/[\\%_]/g, '\\$&')}%`] : [])],
  )
  const filtro = [categoria?.nome, termo].filter(Boolean).join(', ') || null
  let limite: number | null = null
  if (!filtro && ate === hoje && de === `${hoje.slice(0, 7)}-01`) {
    const [[u]]: any = await pool.query('SELECT monthly_expense_budget_limit AS limite FROM users WHERE id = ?', [userId])
    limite = Number(u?.limite) || null
  }
  return textoConsultaDeGastos(
    rows.map((r: any) => ({ descricao: r.description, valor: Number(r.amount), categoria: nomeCategoria(r.category, categorias), data: r.dia })),
    filtro, rotuloPeriodo(de, ate, hoje), hoje, limite,
  )
}
