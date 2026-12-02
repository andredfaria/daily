/**
 * Campos extras de uma compra (aba Compras dos gastos). A compra é um gasto
 * normal da tabela expenses — entra no total e no Dia a dia — só que marcado
 * com kind = 'purchase' e com link do produto e observações opcionais.
 */

export const KINDS = ['expense', 'purchase'] as const
export type ExpenseKind = (typeof KINDS)[number]

export const MAX_URL = 500
export const MAX_NOTES = 255

export type CamposCompra = {
  kind?: ExpenseKind
  product_url?: string | null
  notes?: string | null
}

/**
 * Valida os campos de compra enviados. Retorna só o que veio no corpo:
 * em edição parcial, quem não enviou não é alterado.
 *
 * - kind: só 'expense' ou 'purchase'.
 * - product_url: opcional; vazio vira null; fora de http(s) ou longo demais é erro.
 * - notes: opcional; vazio vira null; acima de 255 caracteres é erro.
 */
export function validarCompra(body: any): CamposCompra | { erro: string } {
  const campos: CamposCompra = {}

  if (body.kind !== undefined) {
    if (!KINDS.includes(body.kind)) return { erro: 'kind inválido' }
    campos.kind = body.kind as ExpenseKind
  }

  if (body.product_url !== undefined) {
    const url = body.product_url === null ? '' : String(body.product_url).trim()
    if (url === '') {
      campos.product_url = null
    } else {
      if (url.length > MAX_URL) return { erro: `Link deve ter no máximo ${MAX_URL} caracteres` }
      let parsed: URL
      try {
        parsed = new URL(url)
      } catch {
        return { erro: 'Link inválido — use um endereço começando com http:// ou https://' }
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { erro: 'Link inválido — use um endereço começando com http:// ou https://' }
      }
      campos.product_url = url
    }
  }

  if (body.notes !== undefined) {
    const notes = body.notes === null ? '' : String(body.notes).trim()
    if (notes === '') {
      campos.notes = null
    } else {
      if (notes.length > MAX_NOTES) return { erro: `Observações devem ter no máximo ${MAX_NOTES} caracteres` }
      campos.notes = notes
    }
  }

  return campos
}
