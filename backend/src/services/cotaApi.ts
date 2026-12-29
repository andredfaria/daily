/**
 * Contador mensal das APIs de fora: as de cotação, com limite no plano gratuito,
 * e a do Claude, que é paga por uso. A contagem fica em memória e o tick de
 * minuto grava (cotaApiStore.ts): os clientes não precisam conhecer o banco, e
 * os testes deles continuam sem rede.
 */

export type Provedor = 'BRAPI_TOKEN' | 'BRAPI_TOKEN_2' | 'brapi_sem_token' | 'coingecko' | 'claude'

const pendentes = new Map<Provedor, number>()

export function contarRequisicao(provedor: Provedor): void {
  pendentes.set(provedor, (pendentes.get(provedor) ?? 0) + 1)
}

/** Entrega o que acumulou e zera. */
export function drenarContagem(): Array<{ provedor: Provedor; requisicoes: number }> {
  const itens = [...pendentes].map(([provedor, requisicoes]) => ({ provedor, requisicoes }))
  pendentes.clear()
  return itens
}

/**
 * Limite do mês; null quando não há teto conhecido. A brapi gratuita dá 1.000
 * por token; o CoinGecko limita por mês só quem usa chave demo (10.000).
 */
export function limiteMensal(provedor: Provedor, env: NodeJS.ProcessEnv = process.env): number | null {
  if (provedor === 'BRAPI_TOKEN' || provedor === 'BRAPI_TOKEN_2') return Number(env.BRAPI_COTA_MENSAL) || 1_000
  if (provedor === 'coingecko' && (env.COINGECKO_API_KEY ?? '').trim()) return Number(env.COINGECKO_COTA_MENSAL) || 10_000
  return null
}

export const NIVEIS_ALERTA = [100, 80] as const

/** Maior nível já alcançado (100 ou 80), ou null. */
export function nivelAtingido(usado: number, limite: number | null): 80 | 100 | null {
  if (!limite || limite <= 0) return null
  const pct = (usado / limite) * 100
  return NIVEIS_ALERTA.find((n) => pct >= n) ?? null
}

export function nomeDoProvedor(provedor: string): string {
  switch (provedor) {
    case 'BRAPI_TOKEN': return 'brapi (token principal)'
    case 'BRAPI_TOKEN_2': return 'brapi (contingência)'
    case 'brapi_sem_token': return 'brapi (sem token)'
    case 'coingecko': return 'CoinGecko'
    default: return provedor
  }
}

export function textoAlertaCota(provedor: string, usado: number, limite: number, nivel: 80 | 100): string {
  const nome = nomeDoProvedor(provedor)
  const uso = `${usado.toLocaleString('pt-BR')} de ${limite.toLocaleString('pt-BR')} requisições do mês`
  return nivel === 100
    ? `🔴 *Cota de cotações esgotada*\n\n${nome}: ${uso}. As cotações desse provedor podem parar até a cota renovar.`
    : `🟡 *Cota de cotações em ${Math.floor((usado / limite) * 100)}%*\n\n${nome}: ${uso}.`
}
