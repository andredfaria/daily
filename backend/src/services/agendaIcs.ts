import { randomBytes } from 'crypto'
import { somarDias } from './datas'
import { formatBRL } from './whatsappCommands'

/**
 * Agenda de vencimentos em iCalendar (RFC 5545), para assinar no Google Agenda
 * ou no Calendário do iPhone. Parte pura; banco e token em routes/agenda.ts.
 */

const PREFIXO = 'agd_'

export function gerarTokenAgenda(): string {
  return PREFIXO + randomBytes(32).toString('base64url')
}

/** "agd_....ics" (o que vem na URL) → token, ou null se não tem a forma certa. */
export function tokenDoArquivo(arquivo: string): string | null {
  return /^(agd_[A-Za-z0-9_-]{43})\.ics$/.exec(arquivo)?.[1] ?? null
}

export interface VencimentoNaAgenda {
  id: string
  nome: string
  /** YYYY-MM-DD */
  vencimento: string
  valor: number
  estimado: boolean
}

const escapar = (s: string): string =>
  s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

/** Linha de no máximo 75 bytes; a continuação começa com espaço. Não corta caractere no meio. */
export function dobrarLinha(linha: string): string {
  const partes: string[] = []
  let atual = ''
  let bytes = 0
  for (const c of linha) {
    const n = Buffer.byteLength(c)
    if (bytes + n > 75) {
      partes.push(atual)
      atual = ' '
      bytes = 1
    }
    atual += c
    bytes += n
  }
  return [...partes, atual].join('\r\n')
}

export function montarAgenda(vencimentos: VencimentoNaAgenda[], mostrarValor: boolean, agora = new Date()): string {
  const carimbo = agora.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const dia = (d: string) => d.replace(/-/g, '')
  const linhas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Rotina//Vencimentos//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Rotina — vencimentos',
    'REFRESH-INTERVAL;VALUE=DURATION:PT12H',
    'X-PUBLISHED-TTL:PT12H',
    ...vencimentos.flatMap((v) => [
      'BEGIN:VEVENT',
      `UID:${v.id}@rotina`,
      `DTSTAMP:${carimbo}`,
      // Dia inteiro: o DTEND é exclusivo, então é o dia seguinte.
      `DTSTART;VALUE=DATE:${dia(v.vencimento)}`,
      `DTEND;VALUE=DATE:${dia(somarDias(v.vencimento, 1))}`,
      `SUMMARY:${escapar(`Vence: ${v.nome}${mostrarValor ? ` — ${formatBRL(v.valor)}${v.estimado ? ' (estimado)' : ''}` : ''}`)}`,
      // Vencimento não ocupa o dia: sem isto a pessoa apareceria como indisponível.
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ]
  return linhas.map(dobrarLinha).join('\r\n') + '\r\n'
}
