import { randomBytes } from 'crypto'
import { CategoriaDoUsuario, acharCategoria, inferirCategoria, montarCategorias } from './expenseCategories'
import type { OrcamentoCategoria } from './orcamentoCategoria'
import { GastoDigitado, parseGasto, parseValor } from './whatsappCommands'

/**
 * Parte pura da integração com o app Atalhos do iPhone: o atalho (que pode
 * virar widget na tela de início) pede o valor e manda para
 * POST /api/atalho/gasto com um token próprio. Banco fica em routes/atalho.ts.
 */

// Prefixo deixa o token reconhecível (num print, num log vazado) e separa do
// token de sessão, que é base64url puro.
export const PREFIXO_TOKEN_ATALHO = 'rtn_'

/** Quantos tokens ativos um usuário pode ter (um por aparelho já sobra). */
export const MAXIMO_TOKENS_ATALHO = 10

/** Token de 256 bits. Como na sessão, o banco guarda só o hash (hashTokenSessao). */
export function gerarTokenAtalho(): string {
  return PREFIXO_TOKEN_ATALHO + randomBytes(32).toString('base64url')
}

export function ehTokenAtalho(token: unknown): token is string {
  return typeof token === 'string' && /^rtn_[A-Za-z0-9_-]{43}$/.test(token)
}

/** Nome do token na lista de Configurações: 1 a 60 caracteres; vazio vira "iPhone". */
export function validarNomeToken(nome: unknown): { nome: string } | { erro: string } {
  if (nome === undefined || nome === null) return { nome: 'iPhone' }
  if (typeof nome !== 'string') return { erro: 'Nome inválido' }
  const limpo = nome.replace(/\s+/g, ' ').trim()
  if (!limpo) return { nome: 'iPhone' }
  if (limpo.length > 60) return { erro: 'Nome com no máximo 60 caracteres' }
  return { nome: limpo }
}

/** Só os primeiros caracteres, para a lista identificar o token sem expô-lo. */
export function inicioDoToken(token: string): string {
  return token.slice(0, PREFIXO_TOKEN_ATALHO.length + 4)
}

const textoOuVazio = (v: unknown): string =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : ''

/**
 * Lê o corpo enviado pelo atalho. Aceita dois jeitos:
 * - `{ texto: "45 mercado" }` — igual ao /gasto do WhatsApp (valor no começo ou
 *   no fim, `#categoria` opcional). É o mais simples de montar no Atalhos: um
 *   único "Pedir entrada".
 * - `{ valor: "45,90", descricao: "mercado", categoria: "lazer" }` — campos
 *   separados; `valor` pode vir como número ou texto e a categoria (nome ou
 *   chave) é opcional, deduzida da descrição quando falta ou não existe.
 */
export function lerGastoDoAtalho(
  corpo: unknown,
  categorias: CategoriaDoUsuario[] = montarCategorias([]),
): GastoDigitado | { erro: string } {
  const b = (corpo && typeof corpo === 'object' ? corpo : {}) as Record<string, unknown>

  const texto = textoOuVazio(b.texto)
  if (texto && b.valor === undefined) {
    const g = parseGasto(texto, categorias)
    return g ?? { erro: 'Não achei o valor. Exemplo: 45 mercado' }
  }

  const bruto = textoOuVazio(b.valor).replace(/\s+/g, '')
  if (!bruto) return { erro: 'Informe o valor do gasto' }
  // O Atalhos manda número com ponto decimal; digitado vem com vírgula.
  const valor = parseValor(bruto)
  if (valor === null) return { erro: 'Valor inválido. Exemplo: 45,90' }

  const descricao = textoOuVazio(b.descricao).replace(/\s+/g, ' ').slice(0, 120).trim()
  const ocultas = new Set(categorias.filter((c) => c.oculta).map((c) => c.key))
  const categoria =
    acharCategoria(textoOuVazio(b.categoria), categorias)?.key ?? inferirCategoria(descricao, ocultas)

  return { valor, descricao: descricao || 'Sem descrição', categoria }
}

const formatBRL = (v: number): string =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/ /g, ' ')

/** Uma linha só: é o que o Atalhos mostra na notificação depois de lançar. */
export function textoGastoLancado(
  g: GastoDigitado, totalDoMes: number, nomeDaCategoria: string, orcamento: OrcamentoCategoria | null = null,
): string {
  const limite = orcamento ? ` ${nomeDaCategoria}: ${orcamento.pct}% de ${formatBRL(orcamento.limite)}.` : ''
  return `Anotado: ${g.descricao} — ${formatBRL(g.valor)} (${nomeDaCategoria}).${limite} Gastos do mês: ${formatBRL(totalDoMes)}`
}
