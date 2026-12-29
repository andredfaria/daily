import type { AlocacaoAlvo, AssetWithQuote, ClasseAtivo, TituloRendaFixa } from '../types'
import { CLASSES } from './rebalanceamento'

export interface PosicaoAgregada {
  patrimonio: number
  investido: number
  resultado: number
  resultadoPct: number
  proventos: number
  /** Lucro ou prejuízo das vendas já feitas. */
  realizado: number
  comPosicao: number
  watchlist: number
  semCotacao: number
}

export interface FatiaAlocacao {
  kind: ClasseAtivo
  valor: number
  pct: number
}

export interface ResultadoAtivo {
  ticker: string
  resultado: number
  resultadoPct: number
}

const ROTULOS: Record<ClasseAtivo, string> = {
  stock: 'Ações',
  fii: 'FIIs',
  crypto: 'Cripto',
  renda_fixa: 'Renda fixa',
}

export function rotuloTipo(kind: ClasseAtivo): string {
  return ROTULOS[kind]
}

// Lavanda, menta e amarelo dos tokens; o azul foi escolhido pela distância para
// os três, inclusive em daltonismo. Recharts precisa do hex.
export const CORES_CLASSE: Record<ClasseAtivo, string> = {
  stock: '#c0c1ff',
  fii: '#7fd8a0',
  crypto: '#facc15',
  renda_fixa: '#4aa8d8',
}

// Quantidade zero é watchlist, não posição — a mesma regra que o alerta aplica
// em buildHitBlock. Cotação ausente também fica de fora: somar o valor
// investido no lugar do atual inventaria um patrimônio que não existe.
function temPosicaoAvaliada(a: AssetWithQuote): boolean {
  return a.quantity > 0 && a.current_value !== null
}

export function agregarPosicao(ativos: AssetWithQuote[]): PosicaoAgregada {
  const base: PosicaoAgregada = {
    patrimonio: 0, investido: 0, resultado: 0, resultadoPct: 0, proventos: 0, realizado: 0,
    comPosicao: 0, watchlist: 0, semCotacao: 0,
  }

  const agregado = ativos.reduce((acc, a) => {
    // Ativo zerado também conta aqui: já rendeu, mesmo fora da carteira.
    acc.proventos += a.dividends
    acc.realizado += a.realized
    if (a.quantity <= 0) {
      acc.watchlist += 1
      return acc
    }
    if (a.current_value === null) {
      acc.semCotacao += 1
      return acc
    }
    acc.patrimonio += a.current_value
    acc.investido += a.invested_value
    acc.resultado += a.profit_loss ?? 0
    acc.comPosicao += 1
    return acc
  }, base)

  // Investido zero é posição sem custo registrado — não há percentual a calcular.
  agregado.resultadoPct = agregado.investido > 0
    ? (agregado.resultado / agregado.investido) * 100
    : 0

  return agregado
}

/** Valorização, vendas, proventos e juros, sobre tudo o que já foi aplicado. */
export function retornoTotal(ativos: AssetWithQuote[], titulos: TituloRendaFixa[] = []): { valor: number; pct: number | null } {
  const avaliados = ativos.filter((a) => a.total_return !== null)
  const valor = avaliados.reduce((s, a) => s + a.total_return!, 0) + titulos.reduce((s, t) => s + (t.hoje?.rendimento ?? 0), 0)
  const aplicado = avaliados.reduce((s, a) => s + a.applied, 0) + titulos.reduce((s, t) => s + t.valor, 0)
  return { valor, pct: aplicado > 0 ? (valor / aplicado) * 100 : null }
}

/** Valor de hoje em cada classe. */
export function valorPorClasse(ativos: AssetWithQuote[], rendaFixa = 0): AlocacaoAlvo {
  const valores: AlocacaoAlvo = { stock: 0, fii: 0, crypto: 0, renda_fixa: rendaFixa }
  for (const a of ativos) if (temPosicaoAvaliada(a)) valores[a.kind] += a.current_value ?? 0
  return valores
}

export function alocacaoPorTipo(ativos: AssetWithQuote[], rendaFixa = 0): FatiaAlocacao[] {
  const valores = valorPorClasse(ativos, rendaFixa)
  const total = CLASSES.reduce((s, c) => s + valores[c], 0)
  if (total <= 0) return []
  return CLASSES
    .map((kind) => ({ kind, valor: valores[kind], pct: (valores[kind] / total) * 100 }))
    .filter((f) => f.valor > 0)
}

/** Retorno total de cada ativo que tem ou já teve posição: valorização, vendas e proventos. */
export function resultadoPorAtivo(ativos: AssetWithQuote[]): ResultadoAtivo[] {
  return ativos
    .filter((a) => a.total_return !== null && a.total_return_pct !== null)
    .map((a) => ({ ticker: a.ticker, resultado: a.total_return!, resultadoPct: a.total_return_pct! }))
    .sort((x, y) => y.resultadoPct - x.resultadoPct)
}

// Posição do preço atual entre o stop e o alvo, de 0 a 100. Sem os dois limites
// não há régua a desenhar — a tela mostra o outro formato nesse caso.
export function progressoAlvoStop(ativo: AssetWithQuote): number | null {
  const preco = ativo.current_price
  const stop = ativo.stop_price
  const alvo = ativo.target_price

  if (preco === null || stop === null || alvo === null) return null
  if (alvo <= stop) return null

  const pct = ((preco - stop) / (alvo - stop)) * 100
  return Math.max(0, Math.min(100, pct))
}
