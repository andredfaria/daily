/**
 * Log estruturado. O backend escreve tudo com console.* no formato
 * "[modulo] mensagem"; aqui esse texto vira uma linha JSON com nível, módulo e
 * hora, que o coletor do servidor consegue filtrar. Em desenvolvimento o texto
 * continua legível.
 *
 * LOG_FORMAT=json|texto força o formato; LOG_LEVEL=debug|info|warn|error corta
 * o que estiver abaixo.
 */
import { format } from 'util'

export type NivelLog = 'debug' | 'info' | 'warn' | 'error'

const ORDEM: Record<NivelLog, number> = { debug: 10, info: 20, warn: 30, error: 40 }

export interface LinhaLog {
  ts: string
  nivel: NivelLog
  modulo?: string
  msg: string
  [campo: string]: unknown
}

/** Separa "[scheduler] tick 08h" em módulo e mensagem; sem colchete fica só a mensagem. */
export function separarModulo(texto: string): { modulo?: string; msg: string } {
  const m = texto.match(/^\s*\[([\w:.-]{1,40})\]\s*([\s\S]*)$/)
  return m ? { modulo: m[1], msg: m[2] } : { msg: texto }
}

export function montarLinha(
  nivel: NivelLog,
  args: unknown[],
  campos: Record<string, unknown> = {},
  agora = new Date(),
): LinhaLog {
  const erro = args.find((a): a is Error => a instanceof Error)
  const texto = format(...(args.map((a) => (a instanceof Error ? a.message : a)) as [unknown, ...unknown[]]))
  return {
    ts: agora.toISOString(),
    nivel,
    ...separarModulo(texto),
    ...campos,
    ...(erro?.stack ? { stack: erro.stack } : {}),
  }
}

export function formatoJson(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.LOG_FORMAT === 'json') return true
  if (env.LOG_FORMAT === 'texto') return false
  return env.NODE_ENV === 'production'
}

export function nivelMinimo(env: NodeJS.ProcessEnv = process.env): NivelLog {
  const pedido = (env.LOG_LEVEL ?? '').toLowerCase()
  return pedido in ORDEM ? (pedido as NivelLog) : 'info'
}

export function deveLogar(nivel: NivelLog, minimo: NivelLog): boolean {
  return ORDEM[nivel] >= ORDEM[minimo]
}

const original = {
  log: console.log.bind(console),
  warn: console.warn.bind(console),
  error: console.error.bind(console),
}

function saida(nivel: NivelLog): (...args: unknown[]) => void {
  return nivel === 'error' ? original.error : nivel === 'warn' ? original.warn : original.log
}

function escrever(nivel: NivelLog, args: unknown[], campos?: Record<string, unknown>): void {
  if (!deveLogar(nivel, nivelMinimo())) return
  if (!formatoJson()) {
    saida(nivel)(...args, ...(campos && Object.keys(campos).length > 0 ? [campos] : []))
    return
  }
  let linha: string
  try {
    linha = JSON.stringify(montarLinha(nivel, args, campos))
  } catch {
    // Campo circular não pode derrubar quem só queria logar.
    linha = JSON.stringify(montarLinha(nivel, args))
  }
  saida(nivel)(linha)
}

/** Para log com campos próprios: log.info('[req] GET /api/bills', { status: 200, ms: 12 }). */
export const log = {
  debug: (msg: string, campos?: Record<string, unknown>) => escrever('debug', [msg], campos),
  info: (msg: string, campos?: Record<string, unknown>) => escrever('info', [msg], campos),
  warn: (msg: string, campos?: Record<string, unknown>) => escrever('warn', [msg], campos),
  error: (msg: string, campos?: Record<string, unknown>) => escrever('error', [msg], campos),
}

let instalado = false

/** Faz console.* passar pelo formato acima. Chamado uma vez, no boot. */
export function instalarLogEstruturado(): void {
  if (instalado) return
  instalado = true
  console.debug = (...args: unknown[]) => escrever('debug', args)
  console.log = (...args: unknown[]) => escrever('info', args)
  console.info = (...args: unknown[]) => escrever('info', args)
  console.warn = (...args: unknown[]) => escrever('warn', args)
  console.error = (...args: unknown[]) => escrever('error', args)
}
