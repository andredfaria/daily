/**
 * O que pode sair na resposta de erro. Detalhe técnico (host do banco, SQL,
 * endereço do WAHA) só aparece com NODE_ENV=development declarado: ambiente sem
 * a variável definida conta como produção.
 */
export const ERRO_GENERICO = 'Erro interno do servidor'

/** Erro previsto, com status e frase que podem ir para a tela. */
export class ErroHttp extends Error {
  constructor(public readonly status: number, mensagem: string) {
    super(mensagem)
    this.name = 'ErroHttp'
  }
}

export function mensagemPublica(err: any, padrao = ERRO_GENERICO): string {
  if (process.env.NODE_ENV === 'development') return err?.message || padrao
  return padrao
}

/** Erros que o express.json lança antes da rota; null quando não é esse o caso. */
export function traduzirErroDeCorpo(err: any): { status: number; mensagem: string } | null {
  const status = Number(err?.status ?? err?.statusCode)
  if (!(status >= 400 && status < 500)) return null
  if (status === 413) return { status, mensagem: 'O conteúdo enviado é grande demais' }
  return { status, mensagem: 'Requisição inválida' }
}

/**
 * Falha de envio pelo WhatsApp em texto que pode ir para a tela. Quando o WAHA
 * respondeu, a mensagem dele ajuda (sessão parada, número inválido); quando nem
 * respondeu, o erro do axios traz host e porta internos e fica só no log.
 */
export function mensagemErroWaha(err: any): string {
  const data = err?.response?.data
  const doWaha = data?.exception?.message ?? data?.message ?? data?.error
  if (typeof doWaha === 'string' && doWaha.trim()) return doWaha
  if (err?.name === 'WhatsAppNumberNotFoundError') return err.message
  return mensagemPublica(err, 'O servidor do WhatsApp não respondeu. Tente de novo em instantes.')
}
