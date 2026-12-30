import { ddmm, diaDaSemana, diaNoMes, doisDigitos, instanteSP, relogioSP, somarDias, somarMeses } from './datas'

/**
 * Lembrete em português corrido: "me lembra de pagar o condomínio amanhã às 9h".
 * As expressões de tempo são recortadas do texto e o que sobra é o assunto.
 * Parte pura: banco e envio ficam em lembretes.ts.
 */

export type Repeticao =
  | { tipo: 'once' }
  /** 0 = domingo. Todo dia = os sete. */
  | { tipo: 'weekly'; dias: number[] }
  /** Dia que o mês não tem vira o último dele. */
  | { tipo: 'monthly'; dia: number }

export type Recorrente = Exclude<Repeticao, { tipo: 'once' }>

export interface Lembrete {
  texto: string
  quando: Date
  repeticao: Repeticao
}

export type LembreteLido =
  | ({ ok: true } & Lembrete)
  | { ok: false; motivo: MotivoLembrete; texto: string }

export type MotivoLembrete = 'sem_texto' | 'sem_quando' | 'sem_hora' | 'passado' | 'data_invalida' | 'intervalo' | 'longo'

export const MAX_TEXTO_LEMBRETE = 300
const HORA_PADRAO = '09:00'
const TODOS = [0, 1, 2, 3, 4, 5, 6]
const UTEIS = [1, 2, 3, 4, 5]

/** Minúsculas sem acento, com o mesmo tamanho do original: os índices servem para os dois. */
const simplificar = (s: string): string =>
  s.replace(/[\u00c0-\u017f]/g, (c) => c.normalize('NFD')[0]).toLowerCase()

/** Pedido de lembrete sem barra. Só o que é claramente para o bot: "lembra que te falei?" não entra. */
const PEDIDO = /^(?:(?:oi|ola|por favor|pfv?|voce pode|pode|poderia|nao esquece de)[,!]?\s+)*(?:me\s+lembr(?:a|e|ar)|lembr[ea]-me|lembrete)\b[\s,:-]*/

export const pareceLembrete = (texto: string): boolean => PEDIDO.test(simplificar(texto.trim()))

class Recorte {
  original: string
  simples: string

  constructor(texto: string) {
    this.original = texto.normalize('NFC').replace(/\s+/g, ' ').trim()
    this.simples = simplificar(this.original)
  }

  tirar(re: RegExp, aceita: (m: RegExpMatchArray) => boolean = () => true): RegExpMatchArray | null {
    const m = this.simples.match(re)
    if (!m || !aceita(m)) return null
    const cortar = (s: string) => `${s.slice(0, m.index)} ${s.slice(m.index! + m[0].length)}`
    this.original = cortar(this.original)
    this.simples = cortar(this.simples)
    return m
  }

  /** O que sobrou, sem as ligações soltas nas pontas ("de ligar", "reunião às"). */
  resto(): string {
    const LIGACAO = '(?:de|que|para|pra|as|a|no|na|em|e|do|da)'
    let texto = this.original.replace(/\s+/g, ' ').replace(/ ([,.;!?])/g, '$1').trim()
    for (let antes = ''; antes !== texto;) {
      antes = texto
      texto = texto
        .replace(new RegExp(`^(?:[\\s,.;:–-]+|${LIGACAO}\\s+)`, 'i'), '')
        .replace(new RegExp(`(?:[\\s,;:–-]+|\\s+${LIGACAO})$`, 'i'), '')
    }
    return texto && texto[0].toUpperCase() + texto.slice(1)
  }
}

const NUMEROS: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  onze: 11, doze: 12, quinze: 15, vinte: 20, trinta: 30, quarenta: 40,
}
const NUM = `(\\d{1,3}|${Object.keys(NUMEROS).join('|')})`
const numero = (s: string): number => NUMEROS[s] ?? Number(s)

const DIAS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado']
// "segunda via", "quarta parcela": número de ordem, não dia da semana.
const DIA = `(?:domingos?|sabados?|(?:segunda|terca|quarta|quinta|sexta)s?(?:[- ]feiras?)?)(?!\\s+(?:via|vez|parte|parcela|dose|chamada|opcao|fase|etapa)\\b)`
const qualDia = (s: string): number => DIAS.findIndex((d) => s.trim().startsWith(d.slice(0, 4)))

const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const MES = `(${MESES.join('|')}|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)`
const PERIODO = '(manha|tarde|noite|madrugada)'
const HORA_DO_PERIODO: Record<string, string> = { madrugada: '05:00', manha: '09:00', cedo: '08:00', tarde: '15:00', noite: '20:00' }

/** "daqui a 20 minutos", "em 2 horas", "daqui a 1h30": minutos a partir de agora. */
function lerEspera(r: Recorte): number | null {
  const ANTES = '\\b(?:daqui(?: a)?|dentro de|em)\\s+(?:uns |umas )?'
  if (r.tirar(new RegExp(`${ANTES}meia hora\\b`))) return 30
  const h = r.tirar(new RegExp(`${ANTES}${NUM}\\s*h(?:oras?|rs?|s)?(?:\\s*(?:e\\s+)?(\\d{1,2}|meia)(?:\\s*min(?:uto)?s?)?)?(?![a-z\\d])`))
  if (h) return numero(h[1]) * 60 + (h[2] === 'meia' ? 30 : Number(h[2] ?? 0))
  const m = r.tirar(new RegExp(`${ANTES}${NUM}\\s*min(?:uto)?s?\\b`))
  return m ? numero(m[1]) : null
}

function lerRepeticao(r: Recorte, hoje: string): Recorrente | null {
  const semana = (dias: number[]): Recorrente => ({ tipo: 'weekly', dias: [...new Set(dias)].sort((a, b) => a - b) })
  const mensal = (dia: number): Recorrente | null => (dia >= 1 && dia <= 31 ? { tipo: 'monthly', dia } : null)

  // "todo dia 5" é do mês; "todo dia 8h" é diário.
  const noMes = r.tirar(/\b(?:todo(?: mes)?(?: no)?|cada) dia (\d{1,2})\b(?!\s*(?:h|:|horas|da (?:manha|tarde|noite)))/)
  if (noMes) return mensal(Number(noMes[1]))
  if (r.tirar(/\b(?:todo mes|todos os meses|mensalmente)\b/)) {
    const dia = r.tirar(/\b(?:no )?dia (\d{1,2})\b/)
    return mensal(dia ? Number(dia[1]) : Number(hoje.slice(8)))
  }
  if (r.tirar(/\b(?:(?:em |nos |de |todos os |todo )?dias? (?:uteis|util)|(?:de |toda )?segunda(?:-feira)? (?:a|ate) sexta(?:-feira)?)\b/)) return semana(UTEIS)
  if (r.tirar(/\b(?:(?:todo|cada) dia|todos os dias|diariamente)\b/)) return semana(TODOS)
  if (r.tirar(/\b(?:(?:todo|nos) fi(?:m|ns) de semana|todos os fi(?:m|ns) de semana)\b/)) return semana([0, 6])
  if (r.tirar(/\b(?:toda semana|todas as semanas|semanalmente)\b/)) {
    const dia = r.tirar(new RegExp(`\\b(?:na |no )?(${DIA})`))
    return semana([dia ? qualDia(dia[1]) : diaDaSemana(hoje)])
  }
  const dias = r.tirar(new RegExp(`\\btod[ao]s?(?: (?:as|os))? (${DIA}(?:(?:\\s*,\\s*|\\s+e\\s+)(?:tod[ao]s? )?${DIA})*)`))
  return dias ? semana(dias[1].split(/\s*,\s*|\s+e\s+/).map((d) => qualDia(d.replace(/^tod[ao]s? /, '')))) : null
}

/** Dia pedido e para onde ele vai se a hora já tiver passado (null = não vai: é erro). */
export interface DiaLido {
  data: string
  seguinte: string | null
}

function lerDia(r: Recorte, hoje: string): DiaLido | 'data_invalida' | null {
  const mes = hoje.slice(0, 7)
  const fixo = (data: string): DiaLido => ({ data, seguinte: null })
  // Data avulsa não recua: "dia 31" em fevereiro é 31 de março, e 29/02 espera o ano bissexto.
  const existe = (m: string, dia: number): boolean => Number(diaNoMes(m, dia).slice(8)) === dia
  const proximas = (meses: string[], dia: number): DiaLido | null => {
    const [data, seguinte = null] = meses.filter((m) => existe(m, dia)).map((m) => diaNoMes(m, dia)).filter((d) => d >= hoje)
    return data ? { data, seguinte } : null
  }
  const noMes = (dia: number): DiaLido | null => proximas([0, 1, 2, 3].map((n) => somarMeses(mes, n)), dia)
  const noAno = (dia: number, m: number, ano?: string): DiaLido | 'data_invalida' => {
    if (dia < 1 || m < 1 || m > 12) return 'data_invalida'
    const noMesDe = (a: number | string): string => `${a}-${doisDigitos(m)}`
    if (ano) {
      const pedido = noMesDe(ano.length === 2 ? `20${ano}` : ano)
      return existe(pedido, dia) ? fixo(diaNoMes(pedido, dia)) : 'data_invalida'
    }
    return proximas(Array.from({ length: 9 }, (_, i) => noMesDe(Number(hoje.slice(0, 4)) + i)), dia) ?? 'data_invalida'
  }

  if (r.tirar(/\bdepois de amanha\b/)) return fixo(somarDias(hoje, 2))
  if (r.tirar(/\bamanha\b/)) return fixo(somarDias(hoje, 1))
  if (r.tirar(/\bhoje\b/)) return fixo(hoje)

  const espera = r.tirar(new RegExp(`\\b(?:daqui(?: a)?|dentro de|em) ${NUM} (dias?|semanas?|mes(?:es)?)\\b`))
  if (espera) {
    const n = numero(espera[1])
    return fixo(espera[2].startsWith('mes') ? diaNoMes(somarMeses(mes, n), Number(hoje.slice(8))) : somarDias(hoje, espera[2].startsWith('sem') ? n * 7 : n))
  }
  const barra = r.tirar(/\b(?:no |em )?(?:dia )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/)
  if (barra) return noAno(Number(barra[1]), Number(barra[2]), barra[3])
  const extenso = r.tirar(new RegExp(`\\b(?:no |em )?(?:dia )?(\\d{1,2})º? de ${MES}(?: (?:de )?(\\d{4}))?\\b`))
  if (extenso) return noAno(Number(extenso[1]), MESES.findIndex((m) => m.startsWith(extenso[2].slice(0, 3))) + 1, extenso[3])
  const outroMes = r.tirar(/\b(?:no )?dia (\d{1,2})º? do (?:mes que vem|proximo mes)\b/)
  if (outroMes) return fixo(diaNoMes(somarMeses(mes, 1), Number(outroMes[1])))
  const dia = r.tirar(/\b(?:no )?dia (\d{1,2}|primeiro)\b/, (m) => m[1] === 'primeiro' || (Number(m[1]) >= 1 && Number(m[1]) <= 31))
  if (dia) return noMes(dia[1] === 'primeiro' ? 1 : Number(dia[1]))

  const naSemana = r.tirar(new RegExp(`\\b(?:(?:na|no|nesta|neste|essa|esse|esta|este)\\s+)?(proxim[ao]\\s+)?(${DIA})(\\s+que\\s+vem)?\\b`))
  if (naSemana) {
    const falta = (qualDia(naSemana[2]) - diaDaSemana(hoje) + 7) % 7
    // Dito no próprio dia, vale hoje se a hora ainda não passou; "que vem" é sempre a próxima.
    if (falta === 0 && !naSemana[1] && !naSemana[3]) return { data: hoje, seguinte: somarDias(hoje, 7) }
    return fixo(somarDias(hoje, falta || 7))
  }
  if (r.tirar(/\b(?:na )?(?:semana que vem|proxima semana)\b/)) return fixo(somarDias(hoje, 7))
  if (r.tirar(/\b(?:no )?(?:mes que vem|proximo mes)\b/)) return fixo(diaNoMes(somarMeses(mes, 1), Number(hoje.slice(8))))
  return null
}

function lerHora(r: Recorte): string | null {
  const montar = (h: number, min: number, periodo?: string): string | null => {
    const hora = (periodo === 'tarde' || periodo === 'noite') && h < 12 ? h + 12 : h
    return hora > 23 || min > 59 ? null : `${doisDigitos(hora)}:${doisDigitos(min)}`
  }
  const minutos = (s?: string): number => (!s ? 0 : s === 'meia' ? 30 : numero(s))
  const AS = '(?:\\b(?:as|a|pelas|la pelas)\\s+)?'
  const DO = `(?:\\s+(?:da|de)\\s+${PERIODO}\\b)?`

  const meioDia = r.tirar(/\b(?:ao )?meio[- ]dia( e meia)?\b/)
  if (meioDia) return meioDia[1] ? '12:30' : '12:00'
  if (r.tirar(/\b(?:a )?meia[- ]noite\b/)) return '00:00'

  const digital = r.tirar(new RegExp(`${AS}\\b(\\d{1,2}):(\\d{2})(?!\\d)(?:\\s*h(?:oras?|rs?|s)?\\b)?${DO}`))
  if (digital) return montar(Number(digital[1]), Number(digital[2]), digital[3])
  const comH = r.tirar(new RegExp(`${AS}\\b${NUM}\\s*h(?:oras?|rs?|s)?(?:\\s*(\\d{2})(?!\\d)|\\s+e\\s+(meia|quinze|\\d{1,2}))?(?![a-z])${DO}`),
    // Sem "às" nem período, "2 horas" é duração: "estudar 2 horas amanhã".
    (m) => m[4] !== undefined || !/\bhoras?\b|\dhoras?\b/.test(m[0]) || /^(?:as|a|pelas|la pelas)\s/.test(m[0]))
  if (comH) return montar(numero(comH[1]), minutos(comH[2] ?? comH[3]), comH[4])
  const comPeriodo = r.tirar(new RegExp(`${AS}\\b${NUM}(?:\\s+e\\s+(meia|quinze|\\d{1,2}))?\\s+da\\s+${PERIODO}\\b`))
  if (comPeriodo) return montar(numero(comPeriodo[1]), minutos(comPeriodo[2]), comPeriodo[3])

  // "às 9": sem o acento pode ser "as 9 caixas", então só vale no fim ou antes de uma ligação.
  const solta = r.tirar(
    new RegExp(`\\b(?:as|pelas)\\s+${NUM}(?:\\s+e\\s+(meia|quinze|\\d{1,2}))?\\b(\\s*(?:$|[,.;!]|(?:de|para|pra|que|no|na|em)\\b))?`),
    (m) => m[3] !== undefined || /[àÀ]/.test(r.original[m.index!]),
  )
  if (solta) return montar(numero(solta[1]), minutos(solta[2]))

  const periodo = r.tirar(new RegExp(`\\b(?:(?:de|pela|a|na)\\s+${PERIODO}|(cedo))\\b`))
  return periodo ? HORA_DO_PERIODO[periodo[1] ?? periodo[2]] : null
}

/** Junta as partes lidas, pela frase ou pelo assistente, e acha a primeira hora que ainda vai chegar. */
export function montarLembrete(
  texto: string, { dia, hora, repeticao }: { dia: DiaLido | null; hora: string | null; repeticao: Recorrente | null }, agora: Date,
): LembreteLido {
  if (!repeticao && !dia && !hora) return { ok: false, motivo: 'sem_quando', texto }
  if (!texto) return { ok: false, motivo: 'sem_texto', texto }
  const { data: hoje } = relogioSP(agora)

  if (repeticao) {
    // "todo dia às 8h a partir de amanhã": o dia lido é o começo.
    const depoisDe = dia && dia.data > hoje ? new Date(instanteSP(dia.data, '00:00').getTime() - 1) : agora
    return { ok: true, texto, repeticao, quando: proximoDisparo(repeticao, hora ?? HORA_PADRAO, depoisDe) }
  }

  // "hoje" sem hora: a hora padrão pode já ter passado, e chutar outra não ajuda.
  if (dia?.data === hoje && !dia.seguinte && !hora) return { ok: false, motivo: 'sem_hora', texto }
  const { data, seguinte } = dia ?? { data: hoje, seguinte: somarDias(hoje, 1) }
  let quando = instanteSP(data, hora ?? HORA_PADRAO)
  if (quando <= agora) {
    if (seguinte) quando = instanteSP(seguinte, hora ?? HORA_PADRAO)
    else return { ok: false, motivo: 'passado', texto }
  }
  return { ok: true, texto, quando, repeticao: { tipo: 'once' } }
}

export function lerLembrete(bruto: string, agora: Date): LembreteLido {
  const r = new Recorte(bruto)
  r.tirar(PEDIDO)
  const { data: hoje } = relogioSP(agora)
  if (/\ba cada \d|\bde \d+ em \d+ ?h/.test(r.simples)) return { ok: false, motivo: 'intervalo', texto: '' }

  const espera = lerEspera(r)
  const repeticao = espera === null ? lerRepeticao(r, hoje) : null
  if (repeticao) r.tirar(/\b(?:a partir d[aeo]|comecando(?: em| n[ao])?)\b/)
  const dia = espera === null ? lerDia(r, hoje) : null
  const hora = espera === null ? lerHora(r) : null
  const texto = r.resto()
  if (texto.length > MAX_TEXTO_LEMBRETE) return { ok: false, motivo: 'longo', texto: '' }
  if (dia === 'data_invalida') return { ok: false, motivo: 'data_invalida', texto }

  if (espera === null) return montarLembrete(texto, { dia, hora, repeticao }, agora)
  if (!texto) return { ok: false, motivo: 'sem_texto', texto }
  const quando = new Date(Math.round((agora.getTime() + espera * 60_000) / 60_000) * 60_000)
  return { ok: true, texto, quando, repeticao: { tipo: 'once' } }
}

/** Primeira vez, depois de `depoisDe`, em que a repetição cai nesta hora de São Paulo. */
export function proximoDisparo(rep: Recorrente, hora: string, depoisDe: Date): Date {
  let data = relogioSP(depoisDe).data
  // Mensal precisa de no máximo dois meses; semanal, de oito dias.
  for (let i = 0; i <= 62; i++, data = somarDias(data, 1)) {
    const cai = rep.tipo === 'weekly' ? rep.dias.includes(diaDaSemana(data)) : data === diaNoMes(data.slice(0, 7), rep.dia)
    if (cai && instanteSP(data, hora) > depoisDe) return instanteSP(data, hora)
  }
  throw new Error('Repetição sem próximo dia')
}

const NOMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const igual = (a: number[], b: number[]): boolean => a.length === b.length && a.every((d) => b.includes(d))

/** "todo dia", "dias úteis", "toda terça e quinta", "todo dia 15"; vazio quando não repete. */
export function rotuloRepeticao(rep: Repeticao): string {
  if (rep.tipo === 'once') return ''
  if (rep.tipo === 'monthly') return `todo dia ${rep.dia}`
  if (igual(rep.dias, TODOS)) return 'todo dia'
  if (igual(rep.dias, UTEIS)) return 'dias úteis'
  if (igual(rep.dias, [0, 6])) return 'fins de semana'
  const nomes = rep.dias.map((d) => NOMES[d])
  const lista = nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}` : nomes[0]
  return `${rep.dias[0] === 0 || rep.dias[0] === 6 ? 'todo' : 'toda'} ${lista}`
}

/** "hoje às 18:00", "amanhã às 09:00", "sexta, 02/01 às 10:00". */
export function quandoPorExtenso(quando: Date, agora: Date): string {
  const { data, hora } = relogioSP(quando)
  const hoje = relogioSP(agora).data
  const ano = data.slice(0, 4) === hoje.slice(0, 4) || data < somarDias(hoje, 180) ? '' : `/${data.slice(0, 4)}`
  const dia = data === hoje ? 'hoje' : data === somarDias(hoje, 1) ? 'amanhã' : `${NOMES[diaDaSemana(data)]}, ${ddmm(data)}${ano}`
  return `${dia} às ${hora}`
}
