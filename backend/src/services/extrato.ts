import { doisDigitos } from './datas'

/**
 * Leitura de extrato bancário e fatura de cartão em OFX e CSV. Parte pura: entra
 * o texto do arquivo, saem os lançamentos. O que fazer com cada um (categoria,
 * repetido, conta) é decidido em importacaoExtrato.ts.
 */

export interface Lancamento {
  data: string // AAAA-MM-DD
  /** Negativo = saída de dinheiro. */
  valor: number
  /** Texto do banco, como veio. */
  descricao: string
}

export interface Extrato {
  formato: 'ofx' | 'csv'
  /** Número da conta, quando o arquivo traz (OFX). Só separa contas iguais em lançamentos iguais. */
  conta: string
  /** Fatura de cartão: o que entra é pagamento ou estorno, não receita. */
  cartao: boolean
  /** CSV de uma coluna de valor só: o sinal muda de banco para banco. null = o arquivo não deixa dúvida. */
  positivoEhGasto: boolean | null
  lancamentos: Lancamento[]
  /** Linhas com cara de lançamento, mas sem data ou valor legível. */
  ignoradas: number
}

/** Mensagem pronta para o usuário. */
export class ErroExtrato extends Error {}

export const MAX_LANCAMENTOS = 2000

export const semAcento = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Aceita 1.234,56, 1,234.56, -45.90, (45,90), 45,90- e 45,90 D. */
export function lerValor(bruto: string): number | null {
  const t = bruto.replace(/\s|R\$|\u00a0/g, '').replace(/[−–]/g, '-')
  if (!/\d/.test(t)) return null
  const negativo = /^-|-$|^\(.*\)$|\dD$/i.test(t)
  const digitos = t.replace(/[^\d.,]/g, '')
  const virgula = digitos.lastIndexOf(',')
  const ponto = digitos.lastIndexOf('.')
  // Casa decimal: o último separador, se depois dele vierem 1 ou 2 dígitos. "1.234" é milhar.
  const sep = Math.max(virgula, ponto)
  const casas = sep === -1 ? 0 : digitos.length - sep - 1
  const decimal = casas === 1 || casas === 2
  const inteiro = (decimal ? digitos.slice(0, sep) : digitos).replace(/[.,]/g, '') || '0'
  const n = Number(decimal ? `${inteiro}.${digitos.slice(sep + 1)}` : inteiro)
  if (!Number.isFinite(n)) return null
  return negativo ? -n : n
}

function montarData(ano: number, mes: number, dia: number): string | null {
  const d = new Date(Date.UTC(ano, mes - 1, dia))
  if (ano < 2000 || ano > 2100 || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null
  return `${ano}-${doisDigitos(mes)}-${doisDigitos(dia)}`
}

/** dd/mm/aaaa, dd/mm/aa, aaaa-mm-dd, aaaammdd e dd/mm (ano da última vez que esse dia passou). */
export function lerData(bruto: string, hoje: string): string | null {
  const t = bruto.trim()
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(t) ?? /^(\d{4})(\d{2})(\d{2})(?!\d)/.exec(t)
  if (m) return montarData(+m[1], +m[2], +m[3])
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/.exec(t)
  if (m) return montarData(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1])
  m = /^(\d{1,2})\/(\d{1,2})$/.exec(t)
  if (!m) return null
  const ano = Number(hoje.slice(0, 4))
  const data = montarData(ano, +m[2], +m[1])
  return data && data > hoje ? montarData(ano - 1, +m[2], +m[1]) : data
}

// ─── OFX ───────────────────────────────────────────────────────────────────

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

const desescapar = (s: string): string =>
  s.replace(/&(#\d+|\w+);/g, (inteiro, e: string) =>
    e[0] === '#' ? String.fromCodePoint(Number(e.slice(1)) || 32) : ENTIDADES[e.toLowerCase()] ?? inteiro)

/** O OFX 1 não fecha as tags: o valor vai até a próxima tag ou o fim da linha. */
function campo(bloco: string, tag: string): string {
  const m = new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i').exec(bloco)
  return m ? desescapar(m[1]).trim() : ''
}

function lerOfx(texto: string, hoje: string): Extrato {
  const blocos = texto.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0])
  const brutos = blocos.map((b) => {
    const nome = campo(b, 'NAME')
    const memo = campo(b, 'MEMO')
    return {
      data: lerData(campo(b, 'DTPOSTED').slice(0, 8), hoje),
      valor: lerValor(campo(b, 'TRNAMT')),
      saida: /^(DEBIT|PAYMENT|CHECK|FEE|SRVCHG|POS|ATM|DIRECTDEBIT|REPEATPMT)$/i.test(campo(b, 'TRNTYPE')),
      descricao: !nome || semAcento(memo).includes(semAcento(nome)) ? memo : !memo ? nome : `${nome} - ${memo}`,
    }
  })
  // Há banco que manda débito sem sinal; aí quem diz é o tipo.
  const semSinal = !brutos.some((b) => (b.valor ?? 0) < 0)
  const lancamentos = brutos.flatMap(({ data, valor, saida, descricao }) =>
    data && valor ? [{ data, valor: semSinal && saida ? -valor : valor, descricao }] : [])
  return {
    formato: 'ofx',
    conta: campo(texto, 'ACCTID'),
    cartao: /<CCSTMTRS>|<CREDITCARDMSGSRSV1>/i.test(texto),
    positivoEhGasto: null,
    lancamentos,
    ignoradas: brutos.filter((b) => !b.data || b.valor === null).length,
  }
}

// ─── CSV ───────────────────────────────────────────────────────────────────

/** Separa em linhas e células, respeitando aspas ("Mercado; padaria" é uma célula só). */
export function lerTabela(texto: string, sep: string): string[][] {
  const linhas: string[][] = []
  let linha: string[] = []
  let celula = ''
  let aspas = false
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]
    if (aspas) {
      if (c !== '"') celula += c
      else if (texto[i + 1] === '"') { celula += '"'; i++ } else aspas = false
    } else if (c === '"' && !celula.trim()) {
      celula = ''
      aspas = true
    } else if (c === sep) {
      linha.push(celula.trim())
      celula = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++
      linhas.push([...linha, celula.trim()])
      linha = []
      celula = ''
    } else celula += c
  }
  if (celula || linha.length) linhas.push([...linha, celula.trim()])
  return linhas.filter((l) => l.some(Boolean))
}

interface Colunas {
  data: number
  /** Na ordem de preferência; vale a primeira preenchida na linha. */
  descricao: number[]
  valor: number
  debito: number
  credito: number
  /** Coluna com D ou C ao lado do valor. */
  sinal: number
  cartao: boolean
}

const DESCRICOES = [/descri/, /title|titulo/, /estabelecimento/, /historico/, /lancamento/, /memo|detalhe/]

function colunasDoCabecalho(linha: string[]): Colunas | null {
  const nomes = linha.map(semAcento)
  const achar = (re: RegExp, menos?: RegExp) => nomes.findIndex((n) => re.test(n) && !menos?.test(n))
  const ehData = /^(data|date|dt)([^a-z]|$)/
  const comMovimento = achar(/^(data|date|dt)([^a-z]).*(compra|lancamento|movimento|transacao)/)
  const data = comMovimento >= 0 ? comMovimento : achar(ehData)
  const emReais = achar(/^(valor|amount|quantia).*r\$/)
  const valor = emReais >= 0 ? emReais : achar(/^(valor|amount|quantia)/, /us\$|dolar/)
  const sinal = achar(/^(deb.?cred|d\/c|natureza)/)
  const debito = achar(/^(valor )?(debito|saida)/)
  const credito = achar(/^(valor )?(credito|entrada)/)
  if (data < 0 || (valor < 0 && debito < 0 && credito < 0)) return null
  const descricao = DESCRICOES.map((re) => achar(re, ehData)).filter((i) => i >= 0)
  return {
    data, valor, debito, credito, sinal,
    descricao: [...new Set(descricao)],
    cartao: nomes.some((n) => /cartao|fatura|parcela/.test(n)) || (nomes.includes('title') && nomes.includes('amount')),
  }
}

/** Arquivo sem cabeçalho (o .txt do Itaú): acha as colunas pelo conteúdo. */
function colunasPeloConteudo(linhas: string[][], hoje: string): Colunas | null {
  const amostra = linhas.slice(0, 50)
  const largura = Math.max(...amostra.map((l) => l.length))
  const acerto = (i: number, serve: (c: string) => boolean) => amostra.filter((l) => serve(l[i] ?? '')).length / amostra.length
  const indices = Array.from({ length: largura }, (_, i) => i)
  const data = indices.find((i) => acerto(i, (c) => lerData(c, hoje) !== null) > 0.8) ?? -1
  const valor = indices.find((i) => i !== data && acerto(i, (c) => /^[-(]?\s*(R\$)?\s*[\d.,]+[.,]\d{2}\)?-?$/.test(c)) > 0.8) ?? -1
  if (data < 0 || valor < 0) return null
  const tamanho = (i: number) => amostra.reduce((s, l) => s + (l[i] ?? '').replace(/[^a-zà-ú]/gi, '').length, 0)
  const descricao = indices.filter((i) => i !== data && i !== valor).sort((a, b) => tamanho(b) - tamanho(a))
  return { data, valor, descricao, debito: -1, credito: -1, sinal: -1, cartao: false }
}

function acharTabela(texto: string, hoje: string): { linhas: string[][]; colunas: Colunas } | null {
  for (const sep of [';', '\t', ',']) {
    const linhas = lerTabela(texto, sep)
    // Vários bancos põem titular, agência e período antes do cabeçalho.
    for (let i = 0; i < Math.min(linhas.length, 30); i++) {
      const colunas = colunasDoCabecalho(linhas[i])
      if (colunas) return { linhas: linhas.slice(i + 1), colunas }
    }
  }
  for (const sep of [';', '\t', ',']) {
    const linhas = lerTabela(texto, sep)
    const colunas = linhas.length > 0 ? colunasPeloConteudo(linhas, hoje) : null
    if (colunas) return { linhas, colunas }
  }
  return null
}

function lerCsv(texto: string, hoje: string, positivoEhGasto?: boolean): Extrato {
  const tabela = acharTabela(texto, hoje)
  if (!tabela) {
    throw new ErroExtrato('Não achei as colunas de data e valor neste arquivo. Exporte o extrato em OFX, ou em CSV com data, descrição e valor.')
  }
  const { linhas, colunas: c } = tabela
  const lancamentos: Lancamento[] = []
  let ignoradas = 0
  for (const l of linhas) {
    const descricao = c.descricao.map((i) => l[i]).find(Boolean) ?? ''
    // "Saldo anterior" e "Saldo do dia" vêm no meio dos lançamentos.
    if (/^(saldo|total)\b/.test(semAcento(descricao))) continue
    const data = lerData(l[c.data] ?? '', hoje)
    let valor: number | null
    if (c.valor >= 0) {
      valor = lerValor(l[c.valor] ?? '')
      if (valor !== null && /^d/i.test(l[c.sinal] ?? '')) valor = -Math.abs(valor)
    } else {
      const debito = Math.abs(lerValor(l[c.debito] ?? '') ?? 0)
      const credito = Math.abs(lerValor(l[c.credito] ?? '') ?? 0)
      valor = debito || credito ? credito - debito : null
    }
    if (data && valor) lancamentos.push({ data, valor, descricao })
    else if (data || valor) ignoradas++
  }

  const umaColuna = c.valor >= 0 && c.sinal < 0
  const positivos = lancamentos.filter((l) => l.valor > 0).length
  // Fatura lista a compra como positiva; extrato de conta, como negativa.
  const palpite = c.cartao || positivos > lancamentos.length / 2
  const inverter = umaColuna && (positivoEhGasto ?? palpite)
  return {
    formato: 'csv',
    conta: '',
    cartao: inverter,
    positivoEhGasto: umaColuna ? inverter : null,
    lancamentos: inverter ? lancamentos.map((l) => ({ ...l, valor: -l.valor })) : lancamentos,
    ignoradas,
  }
}

/** `positivoEhGasto` troca o palpite do sinal no CSV de uma coluna só. */
export function lerExtrato(conteudo: string, hoje: string, positivoEhGasto?: boolean): Extrato {
  const texto = conteudo.replace(/^\ufeff/, '')
  const extrato = /<OFX>|<STMTTRN>/i.test(texto) ? lerOfx(texto, hoje) : lerCsv(texto, hoje, positivoEhGasto)
  if (extrato.lancamentos.length === 0) throw new ErroExtrato('Nenhum lançamento encontrado neste arquivo.')
  if (extrato.lancamentos.length > MAX_LANCAMENTOS) {
    throw new ErroExtrato(`Arquivo com ${extrato.lancamentos.length} lançamentos. Exporte um período menor (até ${MAX_LANCAMENTOS}).`)
  }
  return extrato
}
