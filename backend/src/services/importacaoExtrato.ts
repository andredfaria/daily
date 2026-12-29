import { createHash } from 'crypto'
import { CATEGORIA_RESERVA, inferirCategoria } from './expenseCategories'
import { semAcento, type Extrato, type Lancamento } from './extrato'
import { ddmm } from './datas'

/**
 * Do lançamento do banco à linha da prévia: nome legível, categoria sugerida e
 * o que já existe no app. Parte pura; o que é gravado vem de importacaoStore.ts.
 */

export interface LinhaPrevia {
  /** Identidade do lançamento: importar o mesmo arquivo de novo não duplica. */
  ref: string
  tipo: 'gasto' | 'receita'
  data: string
  descricao: string
  valor: number
  /** Só nos gastos. */
  categoria: string | null
  /** Vem marcada para importar. */
  marcada: boolean
  /** Por que não veio marcada. */
  aviso: string | null
}

export interface Registro {
  /** Dias em que o lançamento pode ter caído no banco (na conta: vencimento e pagamento). */
  datas: string[]
  valor: number
  nome: string
  /** Gasto que já veio de uma importação. */
  ref?: string | null
}

export interface Conhecidos {
  /** import_ref que já estão gravados. */
  refs: ReadonlySet<string>
  gastos: Registro[]
  /** Pagamentos feitos e vencimentos em aberto. */
  contas: Registro[]
  receitas: Registro[]
  /** Última categoria usada em cada descrição (chaveDaDescricao). */
  historico: ReadonlyMap<string, string>
  ocultas: ReadonlySet<string>
}

export interface Previa {
  linhas: LinhaPrevia[]
  jaImportadas: number
}

const espacos = (s: string): string => s.replace(/\s+/g, ' ').trim()

export const chaveDaDescricao = (s: string): string => espacos(semAcento(s))

/**
 * Hash do conteúdo, e não do FITID: há banco que numera o FITID a cada
 * exportação. `n` separa lançamentos idênticos no mesmo dia (duas passagens).
 */
export function refDoLancamento(conta: string, l: Lancamento, n: number): string {
  const texto = [conta, l.data, Math.round(l.valor * 100), chaveDaDescricao(l.descricao), n].join('|')
  return createHash('sha256').update(texto).digest('hex').slice(0, 40)
}

const MINUSCULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e'])
/** SA, ME, SP, RJ... e palavra com número ou ponto (S.A., 24H) ficam em maiúscula. */
const SIGLA = /^(sa|me|[^aeiou]{1,2})$|[\d.]/i

/** "PADARIA DO ZE" → "Padaria do Ze". Texto que já tem minúscula fica como está. */
function suavizar(s: string): string {
  if (/[a-zà-ú]/.test(s) || !/[A-ZÀ-Ú]{4}/.test(s)) return s
  return s.split(' ').map((p, i) => {
    const baixo = p.toLowerCase()
    if (i > 0 && MINUSCULAS.has(baixo)) return baixo
    return SIGLA.test(p) ? p : baixo.replace(/[a-zà-ú]/, (letra) => letra.toUpperCase())
  }).join(' ')
}

const PREFIXO = /^(compra (no|em|com|de) (d[eé]bito|cr[eé]dito|cart[aã]o)( via nupay)?|compra (elo|visa|master\w*|cart[aã]o)|pagamento de (boleto|t[ií]tulo)( efetuado)?|pagamento efetuado|pag\w* (boleto|t[ií]tulo)|d[eé]bito autom[aá]tico)\s*[-–:|]\s*/i
const PIX = /^(transfer[eê]ncia (enviada|recebida)( pelo pix)?|pix (enviado|recebido))\s*[-–:|]?\s+(?=\S)/i

/** Nome curto para a lista: sem o tipo da operação na frente nem CPF e banco atrás. */
export function limparDescricao(bruta: string): string {
  const texto = espacos(bruta)
  const pix = PIX.exec(texto)
  if (pix) {
    // "Cp :60701190-FULANO" é como o Inter escreve o destino.
    const alvo = texto.slice(pix[0].length).replace(/^"?(cp ?: ?\d+ ?- ?)?((de|para) )?/i, '').replace(/"$/, '')
    const nome = suavizar(alvo.split(/\s+[-–]\s+/)[0].trim())
    return `Pix ${/recebid/i.test(pix[0]) ? 'de' : 'para'} ${nome}`.slice(0, 120)
  }
  const semPrefixo = texto.replace(PREFIXO, '').trim()
  return (suavizar(semPrefixo || texto) || 'Sem descrição').slice(0, 120)
}

const FATURA = /pag\w*\.? (de |da )?(fatura|cartao)|fatura (de |do )?cartao|pagto cartao/
const ENTRE_CONTAS = /\b(aplicacao|resgate|rdb|poupanca|cdb|tesouro direto)\b|entre contas|mesma titularidade/

/** Dias entre o lançamento e a data mais próxima do registro. */
const distancia = (r: Registro, data: string): number =>
  Math.min(...r.datas.map((d) => Math.abs(Date.parse(d) - Date.parse(data)) / 86_400_000))

/** Acha o registro de mesmo valor mais perto da data e o tira da lista: um registro explica um lançamento só. */
function parear(l: { data: string; valor: number }, livres: Registro[], janela: number): Registro | null {
  let melhor = -1
  livres.forEach((r, i) => {
    // O que já veio de um extrato tem a data do banco: só o mesmo dia conta.
    if (Math.round(r.valor * 100) !== Math.round(l.valor * 100) || distancia(r, l.data) > (r.ref ? 0 : janela)) return
    if (melhor < 0 || distancia(r, l.data) < distancia(livres[melhor], l.data)) melhor = i
  })
  return melhor < 0 ? null : livres.splice(melhor, 1)[0]
}

/** Conta variável chega com valor diferente do cadastrado: aí vale o nome ("CEMIG ENERGIA" e a conta "Energia"). */
function parearPeloNome(l: { data: string; texto: string }, livres: Registro[], janela: number): Registro | null {
  const i = livres.findIndex((r) => {
    const nome = chaveDaDescricao(r.nome)
    return nome.length >= 4 && ` ${l.texto} `.includes(` ${nome} `) && distancia(r, l.data) <= janela
  })
  return i < 0 ? null : livres.splice(i, 1)[0]
}

export function montarPrevia(extrato: Extrato, conhecidos: Conhecidos): Previa {
  const vezes = new Map<string, number>()
  const lancamentos = extrato.lancamentos.map((l) => {
    const texto = chaveDaDescricao(l.descricao)
    const igual = `${l.data}|${l.valor}|${texto}`
    const n = vezes.get(igual) ?? 0
    vezes.set(igual, n + 1)
    return { ...l, texto, ref: refDoLancamento(extrato.conta, l, n) }
  })
  // O gasto que veio deste mesmo arquivo já tem a própria linha: não explica outra.
  const doArquivo = new Set(lancamentos.map((l) => l.ref))
  const gastos = conhecidos.gastos.filter((g) => !g.ref || !doArquivo.has(g.ref))
  const contas = [...conhecidos.contas]
  const receitas = [...conhecidos.receitas]
  const linhas: LinhaPrevia[] = []
  let jaImportadas = 0

  for (const l of lancamentos) {
    const { texto, ref } = l
    if (conhecidos.refs.has(ref)) { jaImportadas++; continue }

    const descricao = limparDescricao(l.descricao)
    const valor = Math.abs(l.valor)
    const base = { ref, data: l.data, descricao, valor }

    if (l.valor > 0) {
      const repetida = parear({ data: l.data, valor }, receitas, 5)
      const aviso = extrato.cartao ? 'Pagamento ou estorno da fatura'
        : repetida ? `Já está em Receitas: ${repetida.nome}`
        : ENTRE_CONTAS.test(texto) ? 'Parece resgate ou transferência entre contas'
        : null
      // Nem todo Pix recebido é renda: a entrada só vira receita se a pessoa marcar.
      linhas.push({ ...base, tipo: 'receita', categoria: null, marcada: false, aviso })
      continue
    }

    let aviso: string | null = null
    if (FATURA.test(texto)) aviso = 'Pagamento de fatura: as compras do cartão já contam'
    else if (ENTRE_CONTAS.test(texto)) aviso = 'Parece aplicação ou transferência entre contas'
    else {
      const anotado = parear({ data: l.data, valor }, gastos, 3)
      const conta = anotado ? null
        : parear({ data: l.data, valor }, contas, 5) ?? parearPeloNome({ data: l.data, texto }, contas, 10)
      if (anotado) aviso = `Já anotado: ${anotado.nome} em ${ddmm(anotado.datas[0])}`
      else if (conta) aviso = `Parece a conta ${conta.nome} (${ddmm(conta.datas[0])})`
    }
    const categoria = conhecidos.historico.get(chaveDaDescricao(descricao)) ?? inferirCategoria(descricao, conhecidos.ocultas)
    linhas.push({ ...base, tipo: 'gasto', categoria: categoria ?? CATEGORIA_RESERVA, marcada: aviso === null, aviso })
  }

  linhas.sort((a, b) => b.data.localeCompare(a.data))
  return { linhas, jaImportadas }
}
