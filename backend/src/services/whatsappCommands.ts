import { generatePhoneVariant } from './waha'
import type { VariacaoPeriodo } from './benchmarkMath'
import { formatDateSaoPaulo } from './assetMath'
import type { VariacaoDaConta } from './variacaoContaMath'
import type { BlocoFimDeSemana, SituacaoDoLimite } from './orcamentoGastos'
import { ddmm, somarDias } from './datas'
import { CategoriaDoUsuario, chavesOcultas, extrairCategoria, inferirCategoria, montarCategorias } from './expenseCategories'

/**
 * Parte pura dos comandos por WhatsApp e dos blocos do resumo semanal: ler o
 * comando, descobrir quem mandou e montar o texto. O banco fica em
 * acoesWhatsapp.ts; o recebimento e o envio, em whatsappCommandHandler.ts.
 */

const COMANDOS = [
  'contas', 'carteira', 'hoje', 'gasto', 'resumo', 'marcar', 'paguei', 'nota', 'notas',
  'lembrar', 'lembretes', 'cancelar', 'registrar', 'desfazer', 'ajuda',
] as const

/** Outras formas de escrever o mesmo comando. */
const APELIDOS: Record<string, Comando> = { lembrete: 'lembrar' }

export type Comando = (typeof COMANDOS)[number] | 'desconhecido'

const semAcento = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '')

/**
 * Só texto começando com "/" é comando. O resto é conversa e o bot fica
 * quieto — o número também recebe "ok" e "obrigado" em resposta aos lembretes.
 * "/algo" que não existe devolve 'desconhecido': quem usou a barra quis falar
 * com o bot, então vale mostrar a ajuda.
 */
export function parseComando(texto: unknown): Comando | null {
  if (typeof texto !== 'string') return null
  const limpo = texto.trim()
  if (!limpo.startsWith('/')) return null
  const palavra = semAcento(limpo.slice(1).split(/\s+/)[0] ?? '').toLowerCase()
  if ((COMANDOS as readonly string[]).includes(palavra)) return palavra as Comando
  return APELIDOS[palavra] ?? 'desconhecido'
}

/** O que vem depois do comando ("/gasto 45 mercado" → "45 mercado"), como foi digitado. */
export function argumentosDoComando(texto: string): string {
  return texto.trim().replace(/^\/\S*\s*/, '').trim()
}

// --- /gasto ---

/** Maior valor que cabe no DECIMAL(10,2) de expenses.amount. */
export const VALOR_MAXIMO = 99_999_999.99

/**
 * "45", "45,90", "45.90", "1.234,56" e "R$45". Ponto seguido de 3 dígitos é
 * milhar ("1.234" = 1234); seguido de 1 ou 2 é centavo ("45.9" = 45,90).
 */
export function parseValor(token: string): number | null {
  const t = token.replace(/^r\$/i, '')
  let normalizado: string
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) normalizado = t.replace(/\./g, '').replace(',', '.')
  else if (/^\d+(,\d{1,2})?$/.test(t)) normalizado = t.replace(',', '.')
  else if (/^\d+(\.\d{1,2})?$/.test(t)) normalizado = t
  else return null

  const valor = Math.round(Number(normalizado) * 100) / 100
  return valor > 0 && valor <= VALOR_MAXIMO ? valor : null
}

export interface GastoDigitado {
  valor: number
  descricao: string
  /** Chave da categoria (padrão ou id da criada pelo usuário). */
  categoria: string
}

/**
 * Valor no começo ou no fim: "/gasto 45 mercado" e "/gasto mercado 45" valem
 * igual. Sem descrição o gasto entra assim mesmo — melhor anotado sem nome do
 * que perdido. A categoria vem de um "#lazer" no texto ou é deduzida da
 * descrição.
 */
export function parseGasto(args: string, categorias: CategoriaDoUsuario[] = montarCategorias([])): GastoDigitado | null {
  const tokens = args.split(/\s+/).filter((t) => t && t.toLowerCase() !== 'r$')
  if (tokens.length === 0) return null

  let valor = parseValor(tokens[0])
  let resto = tokens.slice(1)
  if (valor === null && tokens.length > 1) {
    valor = parseValor(tokens[tokens.length - 1])
    resto = tokens.slice(0, -1)
  }
  if (valor === null) return null

  const extraido = extrairCategoria(resto.join(' '), categorias)
  const descricao = extraido.descricao.slice(0, 120).trim()
  return {
    valor,
    descricao: descricao || 'Sem descrição',
    categoria: extraido.categoria ?? inferirCategoria(descricao, chavesOcultas(categorias)),
  }
}

export function textoUsoGasto(): string {
  return (
    'Para anotar um gasto, mande o valor e o que foi:\n/gasto 45 mercado\n/gasto 12,50 café\n\n' +
    'A categoria é deduzida pelo nome. Para escolher, use #: /gasto 80 presente #lazer'
  )
}

/** "Gastos do mês: R$ 1.240,00 de R$ 2.000,00" e quanto resta; sem limite, só o total. */
export function linhasDoMes(totalDoMes: number, situacao: SituacaoDoLimite | null): string {
  if (!situacao) return `Gastos do mês: ${formatBRL(totalDoMes)}`
  const { limite, restante, diasRestantes, porDia } = situacao
  const linha = `Gastos do mês: ${formatBRL(totalDoMes)} de ${formatBRL(limite)}\n`
  if (restante < 0) return linha + `⚠️ Passou ${formatBRL(-restante)} do limite`
  if (restante === 0) return linha + '⚠️ O limite do mês acabou'
  if (diasRestantes === 1) return linha + `Restam ${formatBRL(restante)} para hoje, último dia do mês`
  return linha + `Restam ${formatBRL(restante)} (${formatBRL(porDia)} por dia até o fim do mês)`
}

/** Convite no fim de toda resposta que gravou algo. */
export const RODAPE_DESFAZER = '\n\n_Errou? Mande /desfazer_'

export interface GastoNaResposta {
  descricao: string
  valor: number
  /** Nome, não a chave. */
  categoria: string
  /** "ontem", "12/11"; ausente quando é de hoje. */
  dia?: string
}

/** `resumo` são as linhas com o total (e o limite) da categoria e do mês. */
export function textoGastosAnotados(gastos: GastoNaResposta[], resumo: string[], titulo = '💸 Anotado:'): string {
  const dia = (g: GastoNaResposta) => (g.dia ? ` (${g.dia})` : '')
  const corpo = gastos.length === 1
    ? `${titulo} *${gastos[0].descricao}* — ${formatBRL(gastos[0].valor)}${dia(gastos[0])}`
    : `💸 *Anotei ${gastos.length} gastos:* ${formatBRL(gastos.reduce((s, g) => s + g.valor, 0))}\n` +
      gastos.map((g) => `• ${g.descricao} — ${formatBRL(g.valor)}, ${g.categoria}${dia(g)}`).join('\n')
  return `${corpo}\n\n${resumo.join('\n')}${RODAPE_DESFAZER}`
}

/** Vários pedidos na mesma mensagem: uma resposta só, com o convite ao /desfazer uma vez, no fim. */
export function juntarRespostas(textos: string[], gravou: boolean): string {
  const semRodape = textos.map((t) => (t.endsWith(RODAPE_DESFAZER) ? t.slice(0, -RODAPE_DESFAZER.length) : t))
  return semRodape.join('\n\n') + (gravou ? RODAPE_DESFAZER : '')
}

// --- /resumo ---

export interface ResumoDosGastos {
  hoje: number
  mes: number
  situacao: SituacaoDoLimite | null
  fimDeSemana: BlocoFimDeSemana & { total: number; meta: number | null }
}

export function textoResumo(r: ResumoDosGastos): string {
  const f = r.fimDeSemana
  const periodo = f.inicio === f.fim ? ddmm(f.inicio) : `${ddmm(f.inicio)} a ${ddmm(f.fim)}`
  let semana = `${f.emAndamento ? 'Fim de semana' : 'Último fim de semana'} (${periodo}): ${formatBRL(f.total)}`
  if (f.meta !== null) {
    semana += ` de ${formatBRL(f.meta)}`
    if (f.total > f.meta) semana += ' ⚠️'
  }
  return `💰 *Resumo dos gastos*\n\nHoje: ${formatBRL(r.hoje)}\n${semana}\n\n${linhasDoMes(r.mes, r.situacao)}`
}

// --- /marcar ---

export interface PollParaMarcar {
  pollId: string
  nome: string
  itens: string[]
  marcados: string[]
}

export type ItemAchado =
  | { tipo: 'achou'; pollId: string; nome: string; item: string; jaMarcado: boolean }
  | { tipo: 'varios'; opcoes: Array<{ nome: string; item: string }> }
  | { tipo: 'nenhum' }

export const normalizar = (s: string): string => semAcento(s).toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * Casamento por nome do /marcar e do /paguei, sem ligar para acento e
 * maiúscula. Nome exato ganha de trecho: "ler" acha "Ler" mesmo havendo
 * "Ler 10 páginas". Devolve todos os empatados — quem chama decide; com mais
 * de um, a pessoa escolhe em vez de o bot acertar no chute.
 */
export function casarPorNome<T>(opcoes: T[], nomeDe: (o: T) => string, termo: string): T[] {
  const alvo = normalizar(termo)
  if (!alvo) return []
  const todos = opcoes.map((o) => ({ o, chave: normalizar(nomeDe(o)) }))
  const exatos = todos.filter((c) => c.chave === alvo)
  return (exatos.length > 0 ? exatos : todos.filter((c) => c.chave.includes(alvo))).map((c) => c.o)
}

/** Casa o que foi digitado com um item dos checklists de hoje (regra em casarPorNome). */
export function acharItem(polls: PollParaMarcar[], termo: string): ItemAchado {
  const todos = polls.flatMap((p) => p.itens.map((item) => ({ p, item })))
  const candidatos = casarPorNome(todos, (c) => c.item, termo)

  if (candidatos.length === 0) return { tipo: 'nenhum' }
  if (candidatos.length > 1) {
    return { tipo: 'varios', opcoes: candidatos.map((c) => ({ nome: c.p.nome, item: c.item })) }
  }
  const [{ p, item }] = candidatos
  return { tipo: 'achou', pollId: p.pollId, nome: p.nome, item, jaMarcado: p.marcados.includes(item) }
}

/**
 * Marcados de verdade: o voto da enquete mais o que veio por /marcar, na ordem
 * dos itens. A enquete do WhatsApp não sabe do /marcar — sem a união, votar
 * nela depois apagaria o que foi marcado por mensagem.
 */
export function unirMarcados(doPoll: string[], viaComando: string[], itens: string[]): string[] {
  const marcados = new Set([...doPoll, ...viaComando])
  const naOrdem = itens.filter((i) => marcados.has(i))
  // Item que saiu do checklist depois do envio continua contando como na enquete.
  const foraDaLista = doPoll.filter((i) => !itens.includes(i))
  return [...naOrdem, ...foraDaLista]
}

/** Coluna JSON de lista: o mysql2 costuma entregar já parseado, mas não em toda versão. */
export function lerListaJson(bruto: unknown): string[] {
  if (Array.isArray(bruto)) return bruto.map(String)
  if (typeof bruto === 'string') {
    try {
      const v = JSON.parse(bruto)
      return Array.isArray(v) ? v.map(String) : []
    } catch {
      return []
    }
  }
  return []
}

export function textoUsoMarcar(): string {
  return 'Para marcar um item do checklist de hoje:\n/marcar academia\n\nMande /hoje para ver o que falta.'
}

export function textoMarcado(item: string, nome: string, feitos: number, total: number): string {
  const completo = total > 0 && feitos >= total
  return `✅ *${item}* marcado em _${nome}_ (${feitos}/${total})` + (completo ? '\n\n🎉 Checklist completo!' : '')
}

export function textoJaMarcado(item: string, nome: string): string {
  return `*${item}* já estava marcado em _${nome}_.`
}

export function textoItemAmbiguo(termo: string, opcoes: Array<{ nome: string; item: string }>): string {
  return (
    `Achei mais de um item com "${termo}":\n` +
    opcoes.map((o) => `• ${o.item} (_${o.nome}_)`).join('\n') +
    '\n\nMande o nome completo, ex.: /marcar ' + opcoes[0].item
  )
}

export function textoItemNaoEncontrado(termo: string, polls: PollParaMarcar[]): string {
  const pendentes = polls.flatMap((p) => p.itens.filter((i) => !p.marcados.includes(i)))
  if (pendentes.length === 0) return `Não achei "${termo}", e o checklist de hoje já está todo marcado. ✅`
  return `Não achei "${termo}" no checklist de hoje. Ainda faltam:\n` + pendentes.map((i) => `◻️ ${i}`).join('\n')
}

// --- /nota ---

export const textoUsoNota = (): string =>
  'Para guardar uma nota no diário, escreva o texto depois do comando:\n/nota dormi bem, corri 5 km\n\nAs notas ficam em Diário, no app.'

/** Sem repetir o texto: a resposta vai para o log de envios. */
export const textoNotaGuardada = (): string => `📝 Guardei no diário de hoje.${RODAPE_DESFAZER}`

// --- /paguei ---

export interface PagamentoDigitado {
  /** Nome (ou trecho) da conta, como foi digitado. */
  termo: string
  /** Valor pago; null quando não veio — conta fixa não precisa. */
  valor: number | null
}

/**
 * "/paguei luz", "/paguei luz 187,40" e "/paguei 187,40 luz". O valor aceita
 * os formatos do /gasto e vale no começo ou no fim. Sem nome não há o que
 * marcar. Texto igual ao nome de uma conta vale inteiro, sem valor: "/paguei
 * iptu 2026" é a conta "IPTU 2026", não R$ 2.026 na conta "IPTU".
 */
export function parsePaguei(args: string, nomesDasContas: string[] = []): PagamentoDigitado | null {
  const inteiro = normalizar(args)
  if (inteiro && nomesDasContas.some((n) => normalizar(n) === inteiro)) return { termo: args.trim(), valor: null }

  const tokens = args.split(/\s+/).filter((t) => t && t.toLowerCase() !== 'r$')
  if (tokens.length === 0) return null

  let valor = parseValor(tokens[0])
  let resto: string[]
  if (valor !== null) {
    resto = tokens.slice(1)
  } else {
    valor = tokens.length > 1 ? parseValor(tokens[tokens.length - 1]) : null
    resto = valor === null ? tokens : tokens.slice(0, -1)
  }
  const termo = resto.join(' ')
  return termo ? { termo, valor } : null
}

export interface ContaParaPagar {
  billId: string
  /** Nome como cadastrado — é o que vai nas respostas. */
  nome: string
  variavel: boolean
}

export type ContaAchada<T extends ContaParaPagar = ContaParaPagar> =
  | { tipo: 'achou'; conta: T }
  | { tipo: 'varios'; opcoes: T[] }
  | { tipo: 'nenhum' }

/**
 * Reação que vale como "paguei": 👍 (em qualquer tom de pele) ou ✅. Texto
 * vazio é reação retirada, e retirar não desmarca — para isso há o /desfazer.
 */
export function reacaoDePagamento(emoji: unknown): boolean {
  if (typeof emoji !== 'string') return false
  const base = emoji.replace(/[\u{1F3FB}-\u{1F3FF}\u{FE0F}]/gu, '')
  return base === '👍' || base === '✅'
}

/**
 * Parte final do id de uma mensagem ("true_5511...@c.us_3EB0AB" → "3EB0AB"). O
 * miolo muda entre telefone e LID; o final é o mesmo no envio e na reação.
 */
export function idCurtoDaMensagem(id: unknown): string | null {
  if (typeof id !== 'string') return null
  const curto = id.split('_').pop() ?? ''
  // Vai para um LIKE: só entra o que não tem curinga.
  return /^[A-Za-z0-9.-]{8,}$/.test(curto) ? curto : null
}

/** Escolhe a conta entre as ativas com a mesma regra do /marcar. */
export function acharConta<T extends ContaParaPagar>(contas: T[], termo: string): ContaAchada<T> {
  const candidatos = casarPorNome(contas, (c) => c.nome, termo)
  if (candidatos.length === 0) return { tipo: 'nenhum' }
  if (candidatos.length > 1) return { tipo: 'varios', opcoes: candidatos }
  return { tipo: 'achou', conta: candidatos[0] }
}

/** "187,40" e "1.234,50": o valor como a pessoa digitaria no comando. */
const valorDigitavel = (v: number): string =>
  v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function textoUsoPaguei(): string {
  return (
    'Para marcar uma conta como paga, mande o nome dela:\n/paguei luz\n\n' +
    'Conta variável vai com o valor pago: /paguei luz 187,40\n\nMande /contas para ver o que vence.'
  )
}

export function textoContaPaga(nome: string, valor: number, vencimento: string): string {
  return `✅ ${nome} paga (${formatBRL(valor)}, venc. ${ddmm(vencimento)}).`
}

/** "📈 38% acima da média dos últimos 6 pagamentos (R$ 208,00)". */
export function linhaVariacao(v: VariacaoDaConta): string {
  const lado = v.pct > 0 ? 'acima' : 'abaixo'
  return `${v.pct > 0 ? '📈' : '📉'} ${Math.abs(v.pct)}% ${lado} da média dos últimos ${v.pagamentos} pagamentos (${formatBRL(v.media)})`
}

/** Variável sem valor não é marcada; o exemplo usa a estimativa do mês. */
export function textoVariavelSemValor(nome: string, termo: string, estimativa: number): string {
  return `${nome} é variável: manda /paguei ${termo} ${valorDigitavel(estimativa)}`
}

/** paid_at vem em UTC; o dia mostrado é o de São Paulo. */
export function textoContaJaPaga(nome: string, pagaEm: string, porQuem: string | null = null): string {
  return `${nome} já estava paga em ${ddmm(formatDateSaoPaulo(new Date(pagaEm)))}${porQuem ? ` por ${porQuem}` : ''}.`
}

export function textoContaSemVencimento(nome: string): string {
  return `${nome} não tem vencimento neste mês nem nos próximos.`
}

export function textoContaAmbigua(termo: string, opcoes: ContaParaPagar[]): string {
  return (
    `Achei mais de uma conta com "${termo}":\n` +
    opcoes.map((c) => `• ${c.nome}`).join('\n') +
    '\n\nMande o nome completo, ex.: /paguei ' + opcoes[0].nome
  )
}

export function textoContaNaoEncontrada(termo: string): string {
  return `Não achei a conta "${termo}". Confira os nomes em /contas.`
}

/** Texto da mensagem, que muda de lugar conforme a engine do WAHA. */
export function textoDaMensagem(data: any): string | null {
  const texto =
    data?.body ??
    data?._data?.Message?.conversation ??
    data?._data?.Message?.extendedTextMessage?.text ??
    data?._data?.message?.conversation ??
    null
  return typeof texto === 'string' ? texto : null
}

/** Id da mensagem, às vezes string, às vezes { _serialized }. */
export function idDaMensagem(data: any): string | null {
  const id = data?.id?._serialized ?? data?.id ?? data?._data?.Info?.ID ?? null
  return typeof id === 'string' && id.length > 0 ? id : null
}

/** Grupo, status, lista de transmissão ou canal: só conversa direta é atendida. */
export function ehGrupo(data: any): boolean {
  return /@(?:g\.us|broadcast|newsletter)$/.test(String(data?.from ?? '')) || data?._data?.Info?.IsGroup === true
}

/**
 * Valores de users.whatsapp_number que podem ser deste remetente.
 *
 * Telefone vira só dígitos, mais a variante com/sem o 9º dígito — a mesma
 * tolerância do login. LID entra inteiro (`123@lid`), que é como o usuário
 * vindo do webhook fica gravado. As engines espalham o remetente por campos
 * diferentes (e o GOWS manda o telefone em SenderAlt quando o chat é LID),
 * então todos são lidos.
 */
export function candidatosDoRemetente(data: any): string[] {
  const brutos = [
    data?.from,
    data?.participant,
    data?._data?.Info?.Sender,
    data?._data?.Info?.SenderAlt,
    data?._data?.Info?.Chat,
    data?._data?.key?.remoteJid,
    data?._data?.key?.remoteJidAlt,
    data?._data?.key?.senderPn,
  ]

  const candidatos = new Set<string>()
  for (const bruto of brutos) {
    if (typeof bruto !== 'string' || !bruto.includes('@')) continue
    const [usuario, dominio] = bruto.split('@')
    // "5511...:12@s.whatsapp.net" — o ":12" é o aparelho, não o número.
    const semAparelho = usuario.split(':')[0]

    if (dominio === 'lid') {
      candidatos.add(`${semAparelho}@lid`)
    } else if (dominio === 'c.us' || dominio === 's.whatsapp.net') {
      const digitos = semAparelho.replace(/\D/g, '')
      if (digitos.length < 10) continue
      candidatos.add(digitos)
      const variante = generatePhoneVariant(digitos)
      if (variante) candidatos.add(variante)
    }
  }
  return [...candidatos]
}

// --- Datas ('YYYY-MM-DD', sem fuso: as contas já chegam no dia de São Paulo) ---


export function formatBRL(v: number): string {
  return `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

const comSinal = (v: number, texto: string): string => `${v > 0 ? '+' : v < 0 ? '−' : ''}${texto}`
const pct = (v: number): string => comSinal(v, `${Math.abs(v).toFixed(2).replace('.', ',')}%`)
const brlComSinal = (v: number): string => comSinal(v, formatBRL(Math.abs(v)))

// --- Respostas dos comandos ---

/** `assistente`: se a pessoa o ligou; null quando ele não existe neste servidor. */
export function textoAjuda(desconhecido = false, assistente: boolean | null = null): string {
  return (
    (desconhecido ? 'Não conheço esse comando. ' : '') +
    '🤖 *Comandos do Rotina*\n\n' +
    '/contas — o que vence nos próximos 7 dias\n' +
    '/carteira — patrimônio e variação do dia\n' +
    '/hoje — itens do checklist ainda não marcados\n' +
    '/marcar academia — marca um item do checklist de hoje\n' +
    '/gasto 45 mercado — anota um gasto do dia\n' +
    '/resumo — gastos de hoje e do mês, e quanto ainda dá para gastar\n' +
    '/paguei luz 120 — marca uma conta como paga\n' +
    '/lembrar amanhã 15h dentista — avisa você na hora marcada\n' +
    '/lembretes — seus lembretes e como cancelar\n' +
    '/registrar água 500 — anota uma medida (água, peso, sono...)\n' +
    '/nota consulta foi boa — guarda uma nota no diário\n' +
    '/notas — suas últimas notas\n' +
    '/desfazer — desfaz o último registro feito por aqui\n' +
    '/ajuda — esta lista' +
    (assistente === null ? '' : assistente
      ? '\n\nTambém entendo do seu jeito, sem comando: “gastei 45 no mercado ontem”. E leio foto de cupom.'
      : '\n\nQuer escrever do seu jeito ou mandar foto de cupom? Ligue o Assistente em Configurações, no app.')
  )
}

export interface ContaAVencer {
  nome: string
  vencimento: string
  valor: number
  /** Conta variável sem o valor real do mês informado: valor é a estimativa. */
  estimado?: boolean
  /** Instante do pagamento (ISO, UTC); null/ausente = em aberto. */
  pagaEm?: string | null
}

export function rotuloDia(data: string, hoje: string): string {
  if (data === hoje) return 'hoje'
  if (data === somarDias(hoje, 1)) return 'amanhã'
  if (data === somarDias(hoje, -1)) return 'ontem'
  // Passado de outro ano: sem o ano, "10/03" pareceria deste.
  return data < hoje && data.slice(0, 4) !== hoje.slice(0, 4) ? `${ddmm(data)}/${data.slice(0, 4)}` : ddmm(data)
}

/** Linhas "• Luz — R$ 120,00 (amanhã)", na ordem de vencimento; paga troca o "•" por "✅". */
export function linhasContas(contas: ContaAVencer[], hoje: string): string[] {
  return [...contas]
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento))
    .map((c) => `${c.pagaEm ? '✅' : '•'} ${c.nome} — ${formatBRL(c.valor)}${c.estimado ? ' estimado' : ''} (${rotuloDia(c.vencimento, hoje)})`)
}

export function textoContas(contas: ContaAVencer[], hoje: string): string {
  if (contas.length === 0) return '📋 Nenhuma conta vence nos próximos 7 dias. 🎉'
  const total = contas.reduce((s, c) => s + c.valor, 0)
  return (
    '📋 *Contas dos próximos 7 dias*\n\n' +
    linhasContas(contas, hoje).join('\n') +
    `\n\n*Total:* ${formatBRL(total)}`
  )
}

export interface CarteiraAgora {
  patrimonio: number
  /** Variação desde o último snapshot anterior a hoje; null sem histórico. */
  variacao: VariacaoPeriodo | null
  semCotacao: number
  /** Valor bruto de hoje da renda fixa. */
  rendaFixa?: number
}

export function textoCarteira(c: CarteiraAgora, hoje: string): string {
  const rendaFixa = c.rendaFixa ?? 0
  if (c.patrimonio <= 0 && c.semCotacao === 0 && rendaFixa <= 0) return '💼 Nenhuma posição na carteira.'

  let msg = `💼 *Carteira*\n\n*Patrimônio:* ${formatBRL(c.patrimonio + rendaFixa)}`
  if (rendaFixa > 0 && c.patrimonio > 0) msg += `\nAções, FIIs e cripto: ${formatBRL(c.patrimonio)}\nRenda fixa: ${formatBRL(rendaFixa)}`
  if (c.variacao) {
    const desde = c.variacao.inicio === somarDias(hoje, -1) ? 'desde ontem' : `desde ${ddmm(c.variacao.inicio)}`
    msg += `\n*Variação ${desde}:* ${brlComSinal(c.variacao.ganho)} (${pct(c.variacao.pct)})`
  }
  if (c.semCotacao > 0) {
    msg += `\n\n_${c.semCotacao === 1 ? '1 ativo sem cotação ficou' : `${c.semCotacao} ativos sem cotação ficaram`} de fora._`
  }
  return msg
}

export interface PollDeHoje {
  nome: string
  itens: string[]
  marcados: string[]
  /** Metas de hoje com horário que ainda não chegou. */
  depois?: Array<{ hora: number; itens: string[] }>
}

export function textoHoje(polls: PollDeHoje[]): string {
  if (polls.length === 0) return '✅ Nenhum checklist enviado hoje ainda.'

  const blocos = polls.map((p) => {
    const marcados = new Set(p.marcados)
    const pendentes = p.itens.filter((i) => !marcados.has(i))
    const depois = (p.depois ?? []).map((g) => `\n🕗 Às ${g.hora}h: ${g.itens.join(', ')}`).join('')
    if (pendentes.length === 0) return `*${p.nome}*\n✅ Tudo marcado${depois ? ' até agora' : ''}${depois}`
    return `*${p.nome}* (${p.itens.length - pendentes.length}/${p.itens.length})\n` +
      pendentes.map((i) => `◻️ ${i}`).join('\n') + depois
  })
  return '📝 *Checklist de hoje*\n\n' + blocos.join('\n\n')
}

// --- Blocos do resumo semanal ---

export function blocoCarteiraSemana(v: VariacaoPeriodo | null): string | null {
  if (!v || v.patrimonio <= 0) return null
  return (
    `*Carteira:* ${formatBRL(v.patrimonio)}\n` +
    `Na semana: ${brlComSinal(v.ganho)} (${pct(v.pct)})`
  )
}

export interface PollDaSemana {
  checklistId: string
  nome: string
  marcados: string[]
  itens: string[]
  /** Metas por semana dos itens que têm uma. */
  metas?: Map<string, number>
}

/** Frequência semanal de cada item, contando apenas os dias em que ele foi enviado. */
export function blocoChecklistsSemana(polls: PollDaSemana[]): string | null {
  const porChecklist = new Map<string, { nome: string; metas?: Map<string, number>; itens: Map<string, { feitos: number; dias: number }> }>()
  for (const p of polls) {
    const atual = porChecklist.get(p.checklistId) ?? { nome: p.nome, metas: p.metas, itens: new Map() }
    for (const item of new Set([...p.itens, ...p.marcados])) {
      const conta = atual.itens.get(item) ?? { feitos: 0, dias: 0 }
      conta.dias++
      if (p.marcados.includes(item)) conta.feitos++
      atual.itens.set(item, conta)
    }
    porChecklist.set(p.checklistId, atual)
  }
  if (porChecklist.size === 0) return null

  const linhas = [...porChecklist.values()]
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    .flatMap((c) => [
      `*${c.nome}:*`,
      ...[...c.itens.entries()]
        .sort(([a], [b]) => a.localeCompare(b, 'pt-BR'))
        .map(([item, { feitos, dias }]) => {
          const meta = c.metas?.get(item)
          if (meta) return `• ${item}: ${feitos}/${meta} da meta${feitos >= meta ? ' ✅' : ''}`
          return `• ${item}: ${feitos}/${dias} ${dias === 1 ? 'dia' : 'dias'}`
        }),
    ])
  return '*Checklists:*\n' + linhas.join('\n')
}

export function blocoGastosSemana(total: number, quantidade: number): string | null {
  if (quantidade <= 0) return null
  return `*Gastos na semana:* ${formatBRL(total)} em ${quantidade} ${quantidade === 1 ? 'lançamento' : 'lançamentos'}`
}
