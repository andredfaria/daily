// Diário rápido: parte pura (validação e textos do /nota e /notas).
import { formatDateSaoPaulo } from './assetMath'

export const MAX_NOTA = 2000

export function validarNota(texto: unknown): { texto: string } | { erro: string } {
  const limpo = typeof texto === 'string' ? texto.trim() : ''
  if (!limpo) return { erro: 'Escreva a nota' }
  if (limpo.length > MAX_NOTA) return { erro: `A nota deve ter no máximo ${MAX_NOTA} caracteres` }
  return { texto: limpo }
}

/** Busca literal: "%" e "_" digitados não podem virar curinga do LIKE. */
export function termoParaLike(busca: string): string {
  return `%${busca.trim().replace(/[\\%_]/g, '\\$&')}%`
}

export function textoUsoNota(): string {
  return 'Para guardar uma nota, mande:\n/nota consulta foi boa, voltar em 6 meses\n\nMande /notas para ver as últimas.'
}

/** Cada nota aparece cortada: o WhatsApp é para lembrar, o app mostra inteira. */
const MAX_NA_LISTA = 200

export function textoNotas(notas: Array<{ text: string; created_at: Date }>): string {
  if (notas.length === 0) return `📓 Nenhuma nota ainda.\n\n${textoUsoNota()}`
  const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })
  const linhas = notas.map((n) => {
    const [, m, d] = formatDateSaoPaulo(n.created_at).split('-')
    const texto = n.text.length > MAX_NA_LISTA ? `${n.text.slice(0, MAX_NA_LISTA).trimEnd()}…` : n.text
    return `*${d}/${m} ${hora.format(n.created_at)}*\n${texto}`
  })
  return `📓 *Últimas notas*\n\n${linhas.join('\n\n')}`
}
