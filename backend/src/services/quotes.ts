import type { AssetKind } from './assetMath'
import { diaDaSemana, instanteSP, relogioSP, somarDias } from './datas'
import {
  BrapiToken,
  fetchBrapiQuote,
  isFeatureUnavailable,
  isTokenFailure,
  limparMolhoDeTokens,
  marcarTokenRecusado,
  reabilitarToken,
  tokensParaTentar,
  configuredTokens,
} from './brapi'
import { fetchCryptoQuote } from './coingecko'

/**
 * Porta de entrada das cotações. Roteia por tipo de ativo:
 * ação e FII vão para a brapi.dev, criptomoeda vai para o CoinGecko — a brapi
 * cobra plano pago por cripto. O cache e o motivo da falha ficam aqui, iguais
 * para os dois provedores.
 */

export interface Quote {
  ticker: string
  price: number
  shortName: string
  quotedAt: Date
}

/**
 * Por que a cotação não veio. Guardado junto do cache negativo para as rotas
 * conseguirem responder o motivo real em vez de um "não encontrei" genérico —
 * é a diferença entre o usuário corrigir o ticker e o usuário entender que a
 * consulta está temporariamente indisponível.
 */
export type MotivoIndisponivel = 'sem_cotacao' | 'plano_nao_cobre' | 'falha_na_consulta'

export interface ResultadoCotacao {
  quote: Quote | null
  motivo?: MotivoIndisponivel
}

const CACHE_TTL_MS = 10 * 60 * 1000

// A brapi gratuita dá 1.000 requisições por mês e só renova o dado a cada 30
// min: perguntar antes disso gasta cota para receber o mesmo preço.
const B3_TTL_MS = 30 * 60 * 1000
const ABERTURA = '10:00'
const FECHAMENTO = '19:00' // o after-market termina antes, e o dado chega com atraso

/** Até quando vale a cotação da B3 buscada agora: 30 min no pregão; fora dele, até a próxima abertura. */
export function validadeB3(agora: Date): number {
  const { data, hora } = relogioSP(agora)
  const temPregao = (d: string) => diaDaSemana(d) >= 1 && diaDaSemana(d) <= 5
  if (temPregao(data) && hora >= ABERTURA && hora < FECHAMENTO) return agora.getTime() + B3_TTL_MS
  let dia = hora < ABERTURA ? data : somarDias(data, 1)
  while (!temPregao(dia)) dia = somarDias(dia, 1)
  return instanteSP(dia, ABERTURA).getTime()
}

// Falha (rede, ticker sem cotação) também entra em cache, mas com TTL bem menor
// que o de sucesso: sem BRAPI_TOKEN todo ticker fora dos 4 livres falha sempre,
// e sem cache negativo cada GET /api/assets bateria de novo em todos eles (10s de
// timeout cada) até estourar a cota mensal. 60s evita isso sem prender por muito
// tempo uma falha que pode ter sido só uma instabilidade passageira.
const NEGATIVE_CACHE_TTL_MS = 60 * 1000

// A tela consulta cotações a cada carregamento; sem cache um F5 repetido queima
// tanto o limite mensal da brapi quanto o limite por minuto do CoinGecko.
// Chave inclui o tipo (kind:symbol) para não deixar um ticker validado como
// cripto ser aceito como ação (ou vice-versa) a partir de um cache quente.
const cache = new Map<
  string,
  { quote: Quote | null; motivo?: MotivoIndisponivel; expiresAt: number }
>()

// Duas telas pedindo o mesmo ticker ao mesmo tempo dividem a mesma consulta.
const emAndamento = new Map<string, Promise<ResultadoCotacao>>()

export function clearQuoteCache(): void {
  cache.clear()
  emAndamento.clear()
  // O molho dos tokens é o mesmo estado em memória — reset limpa os dois.
  limparMolhoDeTokens()
}

async function buscarCripto(symbol: string): Promise<ResultadoCotacao> {
  try {
    const quote = await fetchCryptoQuote(symbol)
    if (!quote || !Number.isFinite(quote.price)) {
      console.warn(`[coingecko] sem cotação para ${symbol}`)
      return { quote: null, motivo: 'sem_cotacao' }
    }
    return { quote }
  } catch (err: any) {
    // 429 é o limite gratuito por minuto: o cache negativo de 60s segura a
    // próxima tentativa em vez de insistir e continuar bloqueado.
    const status = err?.response?.status
    console.error(
      `[coingecko] erro ao buscar ${symbol}:`,
      status === 429 ? 'limite de requisições atingido' : err.message,
    )
    return { quote: null, motivo: 'falha_na_consulta' }
  }
}

async function buscarNaBrapi(symbol: string): Promise<ResultadoCotacao> {
  if (configuredTokens().length === 0) {
    console.warn('[brapi] nenhum token definido (BRAPI_TOKEN / BRAPI_TOKEN_2) — apenas PETR4, MGLU3, VALE3 e ITUB4 responderão')
  }
  // Sem token ainda vale a tentativa anônima: os 4 tickers livres respondem.
  const disponiveis = tokensParaTentar()
  const tentativas: (BrapiToken | undefined)[] = disponiveis.length > 0 ? disponiveis : [undefined]

  let ultimoErro: any = null
  let semPlano = false

  for (let i = 0; i < tentativas.length; i++) {
    const token = tentativas[i]
    const proximo = tentativas[i + 1]
    try {
      const quote = await fetchBrapiQuote(symbol, token?.valor)

      if (!quote || !Number.isFinite(quote.price)) {
        console.warn(`[brapi] sem cotação para ${symbol}`)
        return { quote: null, motivo: 'sem_cotacao' }
      }

      // Deu certo: se este token estava de molho, está reabilitado.
      if (token) reabilitarToken(token)
      return { quote }
    } catch (err: any) {
      ultimoErro = err

      // Plano não cobre o recurso: tenta o outro token (pode estar em outro
      // plano), mas sem deixar este de molho — ele segue bom para o resto.
      if (isFeatureUnavailable(err)) {
        semPlano = true
        console.warn(
          `[brapi] ${token?.nome ?? 'acesso anônimo'} não cobre ${symbol}: ${err.response.data?.message ?? 'recurso indisponível no plano'}` +
            (proximo ? ` — tentando ${proximo.nome}` : ''),
        )
        continue
      }

      if (token && isTokenFailure(err)) {
        marcarTokenRecusado(token)
        console.warn(
          `[brapi] ${token.nome} recusado (HTTP ${err.response.status})` +
            (proximo ? ` — tentando ${proximo.nome}` : ' — sem token de contingência disponível'),
        )
        continue
      }

      // Rede, 404 ou 5xx: trocar de token não muda nada, para por aqui.
      break
    }
  }

  console.error(`[brapi] erro ao buscar ${symbol}:`, ultimoErro?.message)
  return { quote: null, motivo: semPlano ? 'plano_nao_cobre' : 'falha_na_consulta' }
}

async function obterCotacao(ticker: string, kind: AssetKind): Promise<ResultadoCotacao> {
  const symbol = ticker.trim().toUpperCase()
  const cacheKey = `${kind}:${symbol}`
  const cached = cache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) {
    return { quote: cached.quote, motivo: cached.motivo }
  }

  const jaPedida = emAndamento.get(cacheKey)
  if (jaPedida) return jaPedida

  // Falha nunca sobe: o tick do scheduler precisa continuar.
  const consulta = (kind === 'crypto' ? buscarCripto(symbol) : buscarNaBrapi(symbol)).then((resultado) => {
    const agora = Date.now()
    const validade = kind === 'crypto' ? agora + CACHE_TTL_MS : validadeB3(new Date(agora))
    cache.set(cacheKey, {
      quote: resultado.quote,
      motivo: resultado.motivo,
      expiresAt: resultado.quote ? validade : agora + NEGATIVE_CACHE_TTL_MS,
    })
    return resultado
  }).finally(() => emAndamento.delete(cacheKey))
  emAndamento.set(cacheKey, consulta)
  return consulta
}

export async function fetchQuote(ticker: string, kind: AssetKind): Promise<Quote | null> {
  return (await obterCotacao(ticker, kind)).quote
}

export interface TickerCheck {
  ok: boolean
  motivo?: MotivoIndisponivel
}

export async function validateTicker(ticker: string, kind: AssetKind): Promise<TickerCheck> {
  const { quote, motivo } = await obterCotacao(ticker, kind)
  return quote !== null ? { ok: true } : { ok: false, motivo: motivo ?? 'sem_cotacao' }
}
