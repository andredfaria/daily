import { casarPorNome, normalizar, parseValor } from './whatsappCommands'

/**
 * Medidas (/registrar): água, peso, sono. Parte pura. O checklist responde "fiz
 * ou não fiz"; aqui entra o quanto.
 */

/** 'sum' soma no dia (água); 'last' vale a última leitura do dia (peso, sono). */
export type ModoMedida = 'sum' | 'last'

export interface Medida {
  id: string
  nome: string
  unidade: string
  modo: ModoMedida
  /** Meta por dia no 'sum', valor desejado no 'last'. */
  meta: number | null
}

export const MAX_MEDIDAS = 30

/** Medidas comuns: criadas sozinhas no primeiro /registrar, para não exigir cadastro antes. */
export const PRONTAS: Array<Omit<Medida, 'id' | 'meta'>> = [
  { nome: 'Água', unidade: 'ml', modo: 'sum' },
  { nome: 'Peso', unidade: 'kg', modo: 'last' },
  { nome: 'Sono', unidade: 'h', modo: 'last' },
  { nome: 'Passos', unidade: '', modo: 'last' },
]

export const medidaPronta = (termo: string) => PRONTAS.find((p) => normalizar(p.nome) === normalizar(termo)) ?? null

export function validarMedida(corpo: any): { nome: string; unidade: string; modo: ModoMedida; meta: number | null } | { erro: string } {
  const nome = typeof corpo?.name === 'string' ? corpo.name.trim().replace(/\s+/g, ' ') : ''
  if (!nome) return { erro: 'Informe o nome da medida' }
  if (nome.length > 40) return { erro: 'Nome com no máximo 40 caracteres' }
  const unidade = typeof corpo.unit === 'string' ? corpo.unit.trim() : ''
  if (unidade.length > 15) return { erro: 'Unidade com no máximo 15 caracteres' }
  if (corpo.mode !== 'sum' && corpo.mode !== 'last') return { erro: 'Tipo de medida inválido' }
  let meta: number | null = null
  if (corpo.goal !== null && corpo.goal !== undefined) {
    meta = validarValor(corpo.goal)
    if (meta === null) return { erro: 'Meta inválida' }
  }
  return { nome, unidade, modo: corpo.mode, meta }
}

/** Número positivo com até 2 casas, dentro do DECIMAL(12,2). */
export function validarValor(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null
  const valor = Math.round(v * 100) / 100
  return valor > 0 && valor <= 99_999_999.99 ? valor : null
}

/** "82,4", "500ml" (unidade colada) e "7h30" (horas e minutos → 7,5). */
function lerNumero(token: string, unidades: Set<string>): number | null {
  const horas = /^(\d{1,2})h([0-5]\d)$/i.exec(token)
  if (horas && unidades.has('h')) return Math.round((Number(horas[1]) + Number(horas[2]) / 60) * 100) / 100
  const m = /^([\d.,]+)([^\d.,]*)$/.exec(token)
  if (!m || (m[2] && !unidades.has(normalizar(m[2])))) return null
  return parseValor(m[1])
}

export interface RegistroLido {
  termo: string
  valor: number
}

/** "peso 82,4", "82,4 peso", "água 500 ml", "500ml água" e "sono 7h30". */
export function lerRegistro(args: string, medidas: Pick<Medida, 'nome' | 'unidade'>[]): RegistroLido | null {
  const unidades = new Set([...medidas, ...PRONTAS].map((m) => normalizar(m.unidade)).filter(Boolean))
  let tokens = args.split(/\s+/).filter(Boolean)
  // Unidade solta depois do número: "500 ml" vira "500".
  tokens = tokens.filter((t, i) => !(i > 0 && unidades.has(normalizar(t)) && lerNumero(tokens[i - 1], unidades) !== null))
  if (tokens.length < 2) return null

  const primeiro = lerNumero(tokens[0], unidades)
  if (primeiro !== null) return { valor: primeiro, termo: tokens.slice(1).join(' ') }
  const ultimo = lerNumero(tokens[tokens.length - 1], unidades)
  return ultimo === null ? null : { valor: ultimo, termo: tokens.slice(0, -1).join(' ') }
}

export const acharMedida = (medidas: Medida[], termo: string): Medida[] => casarPorNome(medidas, (m) => m.nome, termo)

export interface RegistroDoDia {
  dia: string
  valor: number
}

/** Um valor por dia. Os registros vêm na ordem em que foram feitos. */
export function serieDiaria(registros: RegistroDoDia[], modo: ModoMedida): RegistroDoDia[] {
  const dias = new Map<string, number>()
  for (const r of registros) dias.set(r.dia, modo === 'sum' ? Math.round(((dias.get(r.dia) ?? 0) + r.valor) * 100) / 100 : r.valor)
  return [...dias.entries()].map(([dia, valor]) => ({ dia, valor })).sort((a, b) => a.dia.localeCompare(b.dia))
}

// --- Textos ---

const num = (v: number): string => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
const comUnidade = (v: number, unidade: string): string => (unidade ? `${num(v)} ${unidade}` : num(v))
const ddmm = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}`

/** " (−0,6 desde 18/12)"; sem leitura anterior ou sem mudança, nada. */
function diferenca(valor: number, anterior: RegistroDoDia | null): string {
  if (!anterior) return ''
  const dif = Math.round((valor - anterior.valor) * 100) / 100
  return dif === 0 ? '' : ` (${dif > 0 ? '+' : '−'}${num(Math.abs(dif))} desde ${ddmm(anterior.dia)})`
}

/** `serie` já com o registro novo; o último ponto é o de hoje. */
export function linhaMedida(m: Medida, serie: RegistroDoDia[], hoje: string): string {
  const ultimo = serie[serie.length - 1]
  if (m.modo === 'sum') {
    const total = ultimo?.dia === hoje ? ultimo.valor : 0
    if (m.meta === null) return `*${m.nome}:* ${comUnidade(total, m.unidade)} hoje`
    return `*${m.nome}:* ${num(total)} de ${comUnidade(m.meta, m.unidade)} hoje${total >= m.meta ? ' ✅' : ''}`
  }
  if (!ultimo) return `*${m.nome}:* sem registro`
  const quando = ultimo.dia === hoje ? '' : ` em ${ddmm(ultimo.dia)}`
  const meta = m.meta === null ? '' : ` · meta ${comUnidade(m.meta, m.unidade)}`
  return `*${m.nome}:* ${comUnidade(ultimo.valor, m.unidade)}${quando}${diferenca(ultimo.valor, serie[serie.length - 2] ?? null)}${meta}`
}

export function textoRegistrado(m: Medida, serie: RegistroDoDia[], hoje: string, criada: boolean): string {
  return `📏 ${linhaMedida(m, serie, hoje)}` +
    (criada ? '\n\nCriei essa medida para você. Meta e unidade ficam em Checklists › Medidas, no app.' : '')
}

export function textoMedidas(linhas: string[]): string {
  if (linhas.length === 0) {
    return '📏 Para registrar uma medida, mande o nome e o valor:\n/registrar água 500\n/registrar peso 82,4\n/registrar sono 7h30\n\n' +
      'Outras medidas são criadas no app, em Checklists › Medidas.'
  }
  return `📏 *Suas medidas*\n\n${linhas.join('\n')}\n\nPara registrar: /registrar água 500`
}

export function textoMedidaNaoEncontrada(termo: string, medidas: Medida[]): string {
  return `Não achei a medida "${termo}".` +
    (medidas.length ? ` As suas são: ${medidas.map((m) => m.nome).join(', ')}.` : '') +
    '\n\nPara criar outra, use o app em Checklists › Medidas.'
}

export function textoMedidaAmbigua(termo: string, opcoes: Medida[]): string {
  return `Achei mais de uma medida com "${termo}":\n${opcoes.map((m) => `• ${m.nome}`).join('\n')}\n\nMande o nome completo.`
}

/** Últimos 7 dias fechados. Média só dos dias com registro, e quantos foram. */
export function blocoMedidasSemana(medidas: Array<{ medida: Medida; serie: RegistroDoDia[] }>): string | null {
  const linhas = medidas.filter((x) => x.serie.length > 0).map(({ medida: m, serie }) => {
    const n = serie.length
    if (m.modo === 'sum') {
      const media = serie.reduce((s, p) => s + p.valor, 0) / n
      const meta = m.meta === null ? '' : `, meta batida em ${serie.filter((p) => p.valor >= m.meta!).length}`
      return `• ${m.nome}: média de ${comUnidade(media, m.unidade)} por dia (${n} ${n === 1 ? 'dia' : 'dias'}${meta})`
    }
    return `• ${m.nome}: ${comUnidade(serie[n - 1].valor, m.unidade)}${n > 1 ? diferenca(serie[n - 1].valor, serie[0]) : ''}`
  })
  return linhas.length ? `*Medidas:*\n${linhas.join('\n')}` : null
}
