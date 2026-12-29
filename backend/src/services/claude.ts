import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import type { z } from 'zod'
import { contarRequisicao } from './cotaApi'

/** Cliente da API do Claude: uma pergunta, uma resposta em formato fixo. Só o assistente do WhatsApp usa. */

const MODELO = 'claude-opus-5-6'

/** Sem a chave no servidor o assistente não existe, e as mensagens sem comando seguem ignoradas. */
export const assistenteDisponivel = (): boolean => !!process.env.ANTHROPIC_API_KEY?.trim()

/** Falha da API, já sem conteúdo: o erro original pode repetir trecho da resposta, que tem texto da pessoa. */
export class ErroClaude extends Error {}

function motivo(err: unknown): string {
  if (err instanceof Anthropic.APIConnectionTimeoutError) return 'tempo esgotado'
  if (err instanceof Anthropic.APIConnectionError) return 'sem conexão'
  if (err instanceof Anthropic.APIError) return `HTTP ${err.status}: ${(err.apiMessage ?? err.type ?? '').slice(0, 200)}`
  return 'resposta fora do formato'
}

let cliente: Anthropic | undefined

export async function perguntar<T extends z.ZodType>(pedido: {
  sistema: string
  mensagem: string | Anthropic.Beta.BetaContentBlockParam[]
  formato: T
  /** Quanto o modelo pensa antes de responder: mais é mais certo, mais lento e mais caro. */
  esforco: 'low' | 'medium'
}): Promise<z.infer<T>> {
  cliente ??= new Anthropic({ timeout: 40_000, maxRetries: 1 })
  contarRequisicao('claude')

  const resposta = await cliente.beta.messages.parse({
    model: process.env.ASSISTENTE_MODELO?.trim() || MODELO,
    max_tokens: 8000,
    system: pedido.sistema,
    messages: [{ role: 'user', content: pedido.mensagem }],
    output_config: { effort: pedido.esforco, format: betaZodOutputFormat(pedido.formato) },
    // Pedido recusado por engano é refeito pela própria API em outro modelo.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
  }).catch((err) => { throw new ErroClaude(motivo(err)) })

  // Recusa e resposta cortada chegam com HTTP 200 e não servem pela metade.
  if (resposta.stop_reason !== 'end_turn' || resposta.parsed_output === null) {
    throw new ErroClaude(`resposta sem uso (${resposta.stop_reason})`)
  }
  return resposta.parsed_output
}
