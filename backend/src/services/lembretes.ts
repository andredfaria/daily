import { formatDateSaoPaulo } from './assetMath'
import { normalizar, somarDias } from './whatsappCommands'

/**
 * Lembretes livres (/lembrar): parte pura. Lê "amanhã 15h dentista" por regras,
 * sem IA, e calcula a próxima data. Tudo em horário de São Paulo; banco e envio
 * ficam em lembreteStore.ts.
 */

export const RECORRENCIAS = ['once', 'daily', 'weekdays', 'weekly', 'monthly'] as const
export type Recorrencia = (typeof RECORRENCIAS)[number]

export const MAX_TEXTO_LEMBRETE = 300
/** Sem hora no pedido, o lembrete sai de manhã. */
export const HORA_PADRAO = '09:00'

/** Data ('YYYY-MM-DD') e hora ('HH:MM') de São Paulo. */
export interface Momento {
  data: string
  hora: string
}

export interface Lembrete extends Momento {
  texto: string
  recorrencia: Recorrencia
  /** Semanal: 0=domingo a 6. Mensal: 1 a 31. */
  dia: number | null
}

export function agoraSaoPaulo(agora = new Date()): Momento {
  const hora = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(agora)
  return { data: formatDateSaoPaulo(agora), hora }
}

/** Instante de uma data e hora de São Paulo. Corrige se o fuso não for −3 (horário de verão). */
export function instanteSaoPaulo({ data, hora }: Momento): Date {
  const utc = (m: Momento) => Date.parse(`${m.data}T${m.hora}:00Z`)
  const palpite = new Date(utc({ data, hora }) + 3 * 3_600_000)
  return new Date(palpite.getTime() + utc({ data, hora }) - utc(agoraSaoPaulo(palpite)))
}

const diaDaSemana = (data: string): number => new Date(`${data}T00:00:00Z`).getUTCDay()
const diaDoMes = (data: string): number => Number(data.slice(8))
const ultimoDia = (data: string): number => {
  const [a, m] = data.split('-').map(Number)
  return new Date(Date.UTC(a, m, 0)).getUTCDate()
}

/** Primeiro dia que serve, a partir de hoje; hoje só vale se a hora ainda não passou. */
function proximoDia(agora: Momento, hora: string, serve: (data: string) => boolean, limite = 62): string | null {
  for (let i = hora > agora.hora ? 0 : 1; i <= limite; i++) {
    const data = somarDias(agora.data, i)
    if (serve(data)) return data
  }
  return null
}

/** Próxima vez de um lembrete recorrente. Dia 31 em mês curto cai no último dia. */
export function proximaVez(recorrencia: Exclude<Recorrencia, 'once'>, dia: number | null, hora: string, agora: Momento): string {
  const serve: Record<typeof recorrencia, (d: string) => boolean> = {
    daily: () => true,
    weekdays: (d) => diaDaSemana(d) >= 1 && diaDaSemana(d) <= 5,
    weekly: (d) => diaDaSemana(d) === dia,
    monthly: (d) => diaDoMes(d) === Math.min(dia ?? 1, ultimoDia(d)),
  }
  return proximoDia(agora, hora, serve[recorrencia])!
}

const DIAS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado']
const NOMES_DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
// "segunda via" e "quinta parcela" não são dia da semana.
const DOW = `(${DIAS.join('|')})(?:-feira| feira)?(?! (?:via|parcela|dose|vez|mao|aula|etapa)\\b)`
const PERIODO = '(?: (?:da|de) (manha|tarde|noite))?'

type Quando =
  | { tipo: 'data'; dias: number }
  | { tipo: 'hoje' }
  | { tipo: 'semana'; dia: number }
  | { tipo: 'mes'; dia: number }
  | { tipo: 'diaMes'; dia: number; mes: number; ano: number | null }
  | { tipo: 'rec'; recorrencia: Exclude<Recorrencia, 'once'>; dia: number | null }

interface Pedaco {
  quando?: Quando
  hora?: string
  /** "daqui a 30 min": já diz data e hora. */
  minutos?: number
}

const hhmm = (h: number, m: number): string => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`

/** "3 da tarde" é 15h; "12 da noite" fica de fora por ser ambíguo. */
function montarHora(h: string, m = '0', periodo?: string): string | null {
  let hora = Number(h)
  if ((periodo === 'tarde' || periodo === 'noite') && hora < 12) hora += 12
  return hora <= 23 && Number(m) <= 59 ? hhmm(hora, Number(m)) : null
}

const numero = (t: string): number => (t === 'um' || t === 'uma' ? 1 : Number(t))

/** Expressões aceitas, já sem acento e em minúsculas. A ordem importa: a mais específica vem antes. */
const REGRAS: Array<[string, (m: string[]) => Pedaco | null]> = [
  ['(?:todos os dias uteis|todo dia util|dias uteis|de segunda a sexta)', () => ({ quando: { tipo: 'rec', recorrencia: 'weekdays', dia: null } })],
  ['tod[oa] (?:mes )?(?:no )?dia (\\d{1,2})', ([, d]) => diaValido(d, (dia) => ({ quando: { tipo: 'rec', recorrencia: 'monthly', dia } }))],
  ['(?:todo dia|todos os dias|diariamente)', () => ({ quando: { tipo: 'rec', recorrencia: 'daily', dia: null } })],
  [`tod[oa]s?(?: [ao]s)? (${DIAS.join('|')})s?(?:-feiras?| feiras?)?`, ([, d]) => ({ quando: { tipo: 'rec', recorrencia: 'weekly', dia: DIAS.indexOf(d) } })],
  ['(?:daqui a|daqui|em) (\\d{1,3}|uma?) ?(min|minutos?|h|hs|horas?|dias?|semanas?)', ([, n, u]) => {
    const q = numero(n)
    if (q < 1) return null
    if (u.startsWith('min')) return { minutos: q }
    if (u.startsWith('h')) return { minutos: q * 60 }
    return { quando: { tipo: 'data', dias: u.startsWith('s') ? q * 7 : q } }
  }],
  ['depois de amanha', () => ({ quando: { tipo: 'data', dias: 2 } })],
  ['amanha', () => ({ quando: { tipo: 'data', dias: 1 } })],
  ['hoje', () => ({ quando: { tipo: 'hoje' } })],
  [`(?:n[ao] )?(?:proxim[ao] )?${DOW}(?: que vem)?`, ([, d]) => ({ quando: { tipo: 'semana', dia: DIAS.indexOf(d) } })],
  ['(?:(?:no|em) )?(?:dia )?(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?', ([, d, m, a]) => {
    const mes = Number(m)
    if (mes < 1 || mes > 12) return null
    return diaValido(d, (dia) => ({ quando: { tipo: 'diaMes', dia, mes, ano: a ? Number(a.length === 2 ? `20${a}` : a) : null } }))
  }],
  ['(?:no )?dia (\\d{1,2})', ([, d]) => diaValido(d, (dia) => ({ quando: { tipo: 'mes', dia } }))],
  [`(?:as? )?(\\d{1,2})(?:h|:)(\\d{2})h?${PERIODO}`, ([, h, m, p]) => comHora(montarHora(h, m, p))],
  [`(?:as? )?(\\d{1,2})(?:h|hs)${PERIODO}`, ([, h, p]) => comHora(montarHora(h, '0', p))],
  // Sem o "às", "2 horas" costuma ser duração: "estudar 2 horas amanhã".
  [`as (\\d{1,2})(?: horas?)?${PERIODO}`, ([, h, p]) => comHora(montarHora(h, '0', p))],
  ['(\\d{1,2}) da (manha|tarde|noite)', ([, h, p]) => comHora(montarHora(h, '0', p))],
  ['(?:ao )?meio[- ]dia', () => ({ hora: '12:00' })],
  ['(?:de|pela|a) (manha|tarde|noite)', ([, p]) => ({ hora: p === 'manha' ? '09:00' : p === 'tarde' ? '15:00' : '20:00' })],
]

function diaValido(d: string, montar: (dia: number) => Pedaco): Pedaco | null {
  const dia = Number(d)
  return dia >= 1 && dia <= 31 ? montar(dia) : null
}
const comHora = (hora: string | null): Pedaco | null => (hora ? { hora } : null)

const NO_COMECO = REGRAS.map(([re, ler]) => [new RegExp(`^${re}(?= |$)`), ler] as const)
const NO_FIM = REGRAS.map(([re, ler]) => [new RegExp(`(?:^|(?<= ))${re}$`), ler] as const)

export type LeituraLembrete = { lembrete: Lembrete } | { erro: 'quando' | 'horas' | 'passou' | 'texto' | 'longo' | 'intervalo' | 'data' }

/**
 * A data e a hora podem vir antes ("amanhã 15h dentista"), depois ("dentista
 * amanhã 15h") ou uma de cada lado. No meio do texto não são lidas. Cada parte
 * é lida uma vez só: em "hoje 20h ligar para a Rosa sexta", o "sexta" fica no texto.
 */
export function lerLembrete(args: string, agora: Momento): LeituraLembrete {
  let palavras = args.split(/\s+/).filter(Boolean)
  if (/\ba cada \d/.test(normalizar(args))) return { erro: 'intervalo' }

  const lido: Pedaco = {}
  const cabe = (p: Pedaco): boolean =>
    p.minutos !== undefined ? !lido.quando && !lido.hora && lido.minutos === undefined
      : lido.minutos === undefined && !(p.quando && lido.quando) && !(p.hora && lido.hora)

  const consumir = (regras: typeof NO_COMECO, doFim: boolean): boolean => {
    // Uma palavra normalizada por palavra digitada, para cortar pelo número delas.
    const linha = palavras.map((p) => normalizar(p).replace(/[,;.]+$/, '') || '-').join(' ')
    for (const [re, ler] of regras) {
      const m = re.exec(linha)
      const p = m && ler(m)
      if (!m || !p || !cabe(p)) continue
      Object.assign(lido, p)
      const n = m[0].split(' ').length
      palavras = doFim ? palavras.slice(0, -n) : palavras.slice(n)
      return true
    }
    return false
  }
  const aparar = () => {
    while (palavras.length > 1 && /^(de|que|para|pra|me)$/.test(normalizar(palavras[0]))
      // "de segunda a sexta" e "de manhã" começam com "de" e são data ou hora.
      && !NO_COMECO.some(([re]) => re.test(normalizar(palavras.join(' '))))) palavras = palavras.slice(1)
  }
  aparar()
  while (consumir(NO_COMECO, false));
  aparar()
  while (consumir(NO_FIM, true));
  if (lido.quando || lido.hora || lido.minutos !== undefined) {
    while (palavras.length > 1 && /^(de|da|do|na|no|em|as|para|pra)$/.test(normalizar(palavras[palavras.length - 1]))) palavras = palavras.slice(0, -1)
  }

  const texto = palavras.join(' ').replace(/[,;]+$/, '').trim()
  if (!lido.quando && !lido.hora && lido.minutos === undefined) return { erro: 'quando' }
  if (!texto) return { erro: 'texto' }
  if (texto.length > MAX_TEXTO_LEMBRETE) return { erro: 'longo' }

  const unico = (m: Momento): LeituraLembrete => ({ lembrete: { texto, recorrencia: 'once', dia: null, ...m } })
  if (lido.minutos !== undefined) {
    return unico(agoraSaoPaulo(new Date(instanteSaoPaulo(agora).getTime() + lido.minutos * 60_000)))
  }

  const hora = lido.hora ?? HORA_PADRAO
  const q = lido.quando
  if (!q) return unico({ data: proximoDia(agora, hora, () => true)!, hora })
  switch (q.tipo) {
    case 'hoje':
      if (!lido.hora) return { erro: 'horas' }
      return hora > agora.hora ? unico({ data: agora.data, hora }) : { erro: 'passou' }
    case 'data':
      return unico({ data: somarDias(agora.data, q.dias), hora })
    case 'semana':
      return unico({ data: proximoDia(agora, hora, (d) => diaDaSemana(d) === q.dia)!, hora })
    case 'mes':
      return unico({ data: proximoDia(agora, hora, (d) => diaDoMes(d) === q.dia, 93)!, hora })
    case 'diaMes': {
      const sufixo = `-${String(q.mes).padStart(2, '0')}-${String(q.dia).padStart(2, '0')}`
      // Até 8 anos à frente por causa do 29/02; 31/02 não existe em ano nenhum.
      const data = q.ano === null ? proximoDia(agora, hora, (d) => d.endsWith(sufixo), 2923) : `${q.ano}${sufixo}`
      if (!data || !dataExiste(data)) return { erro: 'data' }
      return `${data} ${hora}` > `${agora.data} ${agora.hora}` ? unico({ data, hora }) : { erro: 'passou' }
    }
    case 'rec':
      return { lembrete: { texto, recorrencia: q.recorrencia, dia: q.dia, hora, data: proximaVez(q.recorrencia, q.dia, hora, agora) } }
  }
}

function dataExiste(data: string): boolean {
  const d = new Date(`${data}T00:00:00Z`)
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === data
}

/** Mesma regra do comando para o formulário do app: { text, recurrence, date?, day?, time }. */
export function validarLembrete(corpo: any, agora: Momento): { lembrete: Lembrete } | { erro: string } {
  const texto = typeof corpo?.text === 'string' ? corpo.text.trim() : ''
  if (!texto) return { erro: 'Escreva o que lembrar' }
  if (texto.length > MAX_TEXTO_LEMBRETE) return { erro: `O texto deve ter no máximo ${MAX_TEXTO_LEMBRETE} caracteres` }
  const hora = corpo.time
  if (typeof hora !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return { erro: 'Hora inválida' }
  const recorrencia = corpo.recurrence as Recorrencia
  if (!RECORRENCIAS.includes(recorrencia)) return { erro: 'Repetição inválida' }

  if (recorrencia === 'once') {
    const data = corpo.date
    if (typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data) || !dataExiste(data)) return { erro: 'Data inválida' }
    if (`${data} ${hora}` <= `${agora.data} ${agora.hora}`) return { erro: 'Escolha um horário que ainda não passou' }
    return { lembrete: { texto, recorrencia, dia: null, data, hora } }
  }
  let dia: number | null = null
  if (recorrencia === 'weekly' || recorrencia === 'monthly') {
    dia = corpo.day
    const [min, max] = recorrencia === 'weekly' ? [0, 6] : [1, 31]
    if (!Number.isInteger(dia) || dia! < min || dia! > max) return { erro: 'Dia inválido' }
  }
  return { lembrete: { texto, recorrencia, dia, hora, data: proximaVez(recorrencia, dia, hora, agora) } }
}

// --- Textos ---

/** "amanhã, 26/12 às 15:00", "sexta, 01/01/2027 às 09:00", "todo dia 10 às 09:00". */
export function descreverQuando(l: Pick<Lembrete, 'recorrencia' | 'dia' | 'data' | 'hora'>, hoje: string): string {
  const as = `às ${l.hora}`
  switch (l.recorrencia) {
    case 'daily': return `todo dia ${as}`
    case 'weekdays': return `de segunda a sexta ${as}`
    case 'weekly': return `${l.dia === 0 || l.dia === 6 ? 'todo' : 'toda'} ${NOMES_DIAS[l.dia ?? 0]} ${as}`
    case 'monthly': return `todo dia ${l.dia} ${as}`
    case 'once': {
      const [a, m, d] = l.data.split('-')
      const nome = l.data === hoje ? 'hoje' : l.data === somarDias(hoje, 1) ? 'amanhã' : NOMES_DIAS[diaDaSemana(l.data)]
      return `${nome}, ${d}/${m}${a === hoje.slice(0, 4) ? '' : `/${a}`} ${as}`
    }
  }
}

const EXEMPLOS = '/lembrar amanhã 15h dentista\n/lembrar sexta comprar presente\n/lembrar todo dia 10 trocar o filtro\n/lembrar em 30 min tirar o bolo'

export function textoErroLembrete(erro: Extract<LeituraLembrete, { erro: string }>['erro']): string {
  switch (erro) {
    case 'quando': return `Diga quando e o quê. Exemplos:\n${EXEMPLOS}`
    case 'texto': return `Faltou dizer o que lembrar. Exemplos:\n${EXEMPLOS}`
    case 'horas': return 'Hoje a que horas? Exemplo:\n/lembrar hoje 18h comprar pão'
    case 'passou': return 'Esse horário já passou. Mande com outra data ou hora.'
    case 'data': return 'Essa data não existe. Confira o dia e o mês.'
    case 'longo': return `O texto pode ter até ${MAX_TEXTO_LEMBRETE} caracteres. Para guardar algo maior, use /nota.`
    case 'intervalo': return 'Ainda não sei repetir "a cada X horas". Crie um lembrete por horário, por exemplo:\n/lembrar todo dia 8h remédio\n/lembrar todo dia 20h remédio'
  }
}

export function textoLembreteCriado(l: Lembrete, hoje: string): string {
  const primeira = l.recorrencia === 'once' ? '' : `\nPrimeira vez: ${descreverQuando({ ...l, recorrencia: 'once' }, hoje)}`
  return `⏰ Vou lembrar você: *${l.texto}*\n📅 ${descreverQuando(l, hoje)}${primeira}\n\nErrou? Mande /desfazer.`
}

export function textoLembretes(lista: Lembrete[], hoje: string): string {
  if (lista.length === 0) return `⏰ Nenhum lembrete marcado. Exemplos:\n${EXEMPLOS}`
  return (
    '⏰ *Seus lembretes*\n\n' +
    lista.map((l, i) => `${i + 1}. ${l.texto} — ${descreverQuando(l, hoje)}`).join('\n') +
    '\n\nPara cancelar, mande o número ou o nome: /cancelar 1'
  )
}

/** A partir daqui o aviso diz que está atrasado: a pessoa pode já ter perdido a hora. */
export const ATRASO_AVISADO_MIN = 10

export function textoDoLembrete(texto: string, previsto: Momento, atrasoMin: number, hoje: string): string {
  const atraso = atrasoMin >= ATRASO_AVISADO_MIN
    ? `\n\n_Atrasado: era para ${descreverQuando({ recorrencia: 'once', dia: null, data: previsto.data, hora: previsto.hora }, hoje)}._`
    : ''
  return `⏰ *Lembrete*\n${texto}${atraso}`
}
