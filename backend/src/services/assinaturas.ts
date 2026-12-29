import { inferirCategoria } from './expenseCategories'
import { centavos } from './datas'

/**
 * Detecção de assinaturas: cobrança que se repete com o mesmo nome, no mesmo
 * ritmo e quase no mesmo valor. Parte pura; vem dos gastos anotados e das
 * contas que são assinatura.
 */

export type Periodicidade = 'semanal' | 'quinzenal' | 'mensal' | 'trimestral' | 'semestral' | 'anual'

export const VEZES_NO_ANO: Record<Periodicidade, number> = {
  semanal: 52, quinzenal: 26, mensal: 12, trimestral: 4, semestral: 2, anual: 1,
}

export interface GastoParaAnalise {
  descricao: string
  valor: number
  data: string // AAAA-MM-DD
  categoria: string
}

export interface ContaParaAnalise {
  nome: string
  valor: number
  recorrencia: string
  categoria: string | null
}

export interface Assinatura {
  /** Nome normalizado: identifica a assinatura e é o que se guarda ao ignorar. */
  chave: string
  nome: string
  valor: number
  periodicidade: Periodicidade
  totalAnual: number
  /** Dia da última cobrança; null para conta. */
  ultima: string | null
  origem: 'gasto' | 'conta'
  /** Preço antes do último reajuste; null se não mudou. */
  valorAnterior: number | null
}

// Palavras de extrato e de cobrança que não dizem de quem é.
const RUIDO = new Set([
  'compra', 'pagamento', 'pagto', 'pag', 'debito', 'credito', 'cartao', 'automatico', 'mensalidade', 'mensal',
  'anual', 'assinatura', 'plano', 'com', 'br', 'www', 'de', 'do', 'da', 'no', 'na', 'em', 'pix',
])

/** "NETFLIX.COM 12/2026" e "Netflix" viram "netflix". */
export function chaveDaAssinatura(descricao: string): string {
  const palavras = descricao.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((p) => p && !/^\d+$/.test(p))
  const uteis = palavras.filter((p) => !RUIDO.has(p))
  return (uteis.length > 0 ? uteis : palavras).join(' ').slice(0, 120)
}

const dias = (de: string, ate: string): number => Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000)

/** Maior valor até 15% acima do menor: tolera reajuste e câmbio, não conta de luz. */
const valoresEstaveis = (c: GastoParaAnalise[], folga: number): boolean => {
  const valores = c.map((g) => g.valor)
  return Math.max(...valores) <= Math.min(...valores) * (1 + folga)
}

function ritmo(cobrancas: GastoParaAnalise[], ehAssinatura: boolean, hoje: string): 'mensal' | 'anual' | null {
  const ultima = cobrancas[cobrancas.length - 1]
  // Categoria ou nome já dizem que é assinatura: duas cobranças bastam.
  const minimo = ehAssinatura ? 2 : 3
  const recentes = cobrancas.slice(-3)
  const intervalos = recentes.slice(1).map((c, i) => dias(recentes[i].data, c.data))

  if (cobrancas.length >= minimo && intervalos.every((d) => d >= 26 && d <= 35)
    && dias(ultima.data, hoje) <= 40 && valoresEstaveis(recentes, 0.15)) return 'mensal'

  const [penultima] = cobrancas.slice(-2)
  if (cobrancas.length >= 2) {
    const d = dias(penultima.data, ultima.data)
    if (d >= 350 && d <= 380 && dias(ultima.data, hoje) <= 380 && valoresEstaveis([penultima, ultima], 0.3)) return 'anual'
  }
  return null
}

const RECORRENCIAS: Record<string, Periodicidade> = {
  weekly: 'semanal', biweekly: 'quinzenal', monthly: 'mensal', quarterly: 'trimestral', semiannual: 'semestral', annual: 'anual',
}

export function detectarAssinaturas(gastos: GastoParaAnalise[], contas: ContaParaAnalise[], hoje: string): Assinatura[] {
  const achadas = new Map<string, Assinatura>()

  for (const c of contas) {
    const periodicidade = RECORRENCIAS[c.recorrencia]
    if (!periodicidade) continue
    if (c.categoria !== 'assinaturas' && inferirCategoria(c.nome) !== 'assinaturas') continue
    const chave = chaveDaAssinatura(c.nome)
    achadas.set(chave, {
      chave, nome: c.nome, valor: c.valor, periodicidade, totalAnual: centavos(c.valor * VEZES_NO_ANO[periodicidade]),
      ultima: null, origem: 'conta', valorAnterior: null,
    })
  }

  const grupos = new Map<string, GastoParaAnalise[]>()
  for (const g of gastos) {
    const chave = chaveDaAssinatura(g.descricao)
    if (chave) grupos.set(chave, [...(grupos.get(chave) ?? []), g])
  }

  for (const [chave, lista] of grupos) {
    // A mesma assinatura cadastrada como conta não conta duas vezes no total.
    if (achadas.has(chave)) continue
    const cobrancas = [...lista].sort((a, b) => a.data.localeCompare(b.data))
    const ultima = cobrancas[cobrancas.length - 1]
    const ehAssinatura = ultima.categoria === 'assinaturas' || inferirCategoria(ultima.descricao) === 'assinaturas'
    const periodicidade = ritmo(cobrancas, ehAssinatura, hoje)
    if (!periodicidade) continue
    const anterior = cobrancas[cobrancas.length - 2]
    achadas.set(chave, {
      chave,
      nome: ultima.descricao,
      valor: ultima.valor,
      periodicidade,
      totalAnual: centavos(ultima.valor * VEZES_NO_ANO[periodicidade]),
      ultima: ultima.data,
      origem: 'gasto',
      valorAnterior: anterior.valor !== ultima.valor ? anterior.valor : null,
    })
  }

  return [...achadas.values()].sort((a, b) => b.totalAnual - a.totalAnual || a.nome.localeCompare(b.nome, 'pt-BR'))
}
