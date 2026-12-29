import { Router, Request, Response, NextFunction } from 'express'
import pool from '../db'
import { formatDateSaoPaulo } from '../services/assetMath'
import { carregarCategorias } from '../services/expenseCategoryStore'
import { nomeCategoria } from '../services/expenseCategories'
import { situacaoDaCategoria } from '../services/orcamentoCategoriaStore'
import { hashTokenSessao } from '../services/sessionToken'
import { registrarAtividade } from '../services/activityLog'
import {
  MAXIMO_TOKENS_ATALHO,
  ehTokenAtalho,
  gerarTokenAtalho,
  inicioDoToken,
  lerGastoDoAtalho,
  textoGastoLancado,
  validarNomeToken,
} from '../services/atalhoIphone'

/**
 * Integração com o app Atalhos do iPhone. Duas partes:
 * - `atalhoRouter` (/api/atalho, antes do authMiddleware): o que o atalho chama,
 *   autenticado só pelo token `rtn_...`. Token de sessão não entra aqui, e o
 *   token do atalho não entra no resto da API.
 * - `atalhoTokensRouter` (/api/integracoes/atalho, atrás do authMiddleware): o
 *   app cria, lista e revoga os tokens. O token só aparece na resposta da criação.
 */

export const atalhoRouter = Router()

async function tokenDoAtalho(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : null
  if (!ehTokenAtalho(token)) {
    return res.status(401).json({ error: 'Token do atalho ausente ou inválido', mensagem: 'Token do atalho inválido. Gere outro em Configurações › Atalho do iPhone.' })
  }
  try {
    const [rows]: any = await pool.query('SELECT id, user_id FROM atalho_tokens WHERE token_hash = ? LIMIT 1', [hashTokenSessao(token)])
    if (!rows.length) {
      return res.status(401).json({ error: 'Token do atalho revogado ou inexistente', mensagem: 'Este atalho foi desconectado. Gere outro token em Configurações › Atalho do iPhone.' })
    }
    req.userId = rows[0].user_id
    res.locals.atalhoTokenId = rows[0].id
    // Uma escrita por minuto basta para a coluna "último uso" da lista.
    void pool
      .query('UPDATE atalho_tokens SET last_used_at = NOW() WHERE id = ? AND (last_used_at IS NULL OR last_used_at < DATE_SUB(NOW(), INTERVAL 1 MINUTE))', [rows[0].id])
      .catch(() => {})
    next()
  } catch (err) {
    console.error('[atalho] erro ao validar token:', err)
    res.status(500).json({ error: 'Erro interno do servidor', mensagem: 'Erro no servidor. Tente de novo.' })
  }
}

atalhoRouter.use(tokenDoAtalho)

const totalDoMes = async (userId: string, hoje: string): Promise<number> => {
  const [[{ total }]]: any = await pool.query(
    'SELECT COALESCE(SUM(amount), 0) AS total FROM expenses WHERE user_id = ? AND spent_on BETWEEN ? AND ?',
    [userId, `${hoje.slice(0, 7)}-01`, hoje],
  )
  return Number(total) || 0
}

// POST /api/atalho/gasto — { texto: "45 mercado" } ou { valor, descricao?, categoria? }
// Responde `mensagem` pronta para o Atalhos mostrar na notificação.
atalhoRouter.post('/gasto', async (req: Request, res: Response) => {
  const userId = req.userId!
  try {
    const categorias = await carregarCategorias(userId)
    const g = lerGastoDoAtalho(req.body, categorias)
    if ('erro' in g) return res.status(400).json({ error: g.erro, mensagem: g.erro })

    const hoje = formatDateSaoPaulo(new Date())
    await pool.query(
      `INSERT INTO expenses (user_id, amount, description, category, spent_on, source)
       VALUES (?, ?, ?, ?, ?, 'atalho')`,
      [userId, g.valor, g.descricao, g.categoria, hoje],
    )
    const total = await totalDoMes(userId, hoje)
    const categoria = nomeCategoria(g.categoria, categorias)
    const { orcamento } = await situacaoDaCategoria(userId, g.categoria, hoje.slice(0, 7))
    void registrarAtividade({ userId, kind: 'comando', ref: 'atalho', detail: 'gasto' })
    console.log(`[atalho] gasto de ${g.valor} anotado para ${userId}`)

    res.status(201).json({
      ok: true,
      mensagem: textoGastoLancado(g, total, categoria, orcamento),
      gasto: { valor: g.valor, descricao: g.descricao, categoria, data: hoje },
      total_mes: total,
    })
  } catch (err) {
    console.error('[atalho] erro ao anotar gasto:', err)
    res.status(500).json({ error: 'Erro interno do servidor', mensagem: 'Não consegui anotar. Tente de novo.' })
  }
})

// GET /api/atalho/resumo — total do mês e do dia, para um atalho de consulta.
atalhoRouter.get('/resumo', async (req: Request, res: Response) => {
  const userId = req.userId!
  try {
    const hoje = formatDateSaoPaulo(new Date())
    const [[{ dia }]]: any = await pool.query(
      'SELECT COALESCE(SUM(amount), 0) AS dia FROM expenses WHERE user_id = ? AND spent_on = ?',
      [userId, hoje],
    )
    const [[u]]: any = await pool.query('SELECT monthly_expense_budget_limit AS limite FROM users WHERE id = ?', [userId])
    const total = await totalDoMes(userId, hoje)
    const limite = u?.limite == null ? null : Number(u.limite)
    const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/ /g, ' ')
    const mensagem =
      `Hoje: ${brl(Number(dia) || 0)}. Mês: ${brl(total)}` + (limite ? ` de ${brl(limite)}` : '') + '.'
    res.json({ data: hoje, total_dia: Number(dia) || 0, total_mes: total, limite_mes: limite, mensagem })
  } catch (err) {
    console.error('[atalho] erro no resumo:', err)
    res.status(500).json({ error: 'Erro interno do servidor', mensagem: 'Não consegui buscar o resumo.' })
  }
})

export const atalhoTokensRouter = Router()

// GET /api/integracoes/atalho — tokens do usuário (sem o token, só o começo)
atalhoTokensRouter.get('/', async (req: Request, res: Response) => {
  try {
    const [rows]: any = await pool.query(
      `SELECT id, name, token_inicio, created_at, last_used_at
         FROM atalho_tokens WHERE user_id = ? ORDER BY created_at DESC`,
      [req.userId],
    )
    res.json(rows)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// POST /api/integracoes/atalho — { name? } → { id, name, token }. Única vez em que o token sai.
atalhoTokensRouter.post('/', async (req: Request, res: Response) => {
  try {
    const v = validarNomeToken(req.body?.name)
    if ('erro' in v) return res.status(400).json({ error: v.erro })
    const [[{ qtd }]]: any = await pool.query('SELECT COUNT(*) AS qtd FROM atalho_tokens WHERE user_id = ?', [req.userId])
    if (Number(qtd) >= MAXIMO_TOKENS_ATALHO) {
      return res.status(400).json({ error: `Limite de ${MAXIMO_TOKENS_ATALHO} atalhos. Desconecte um antes de criar outro.` })
    }
    const token = gerarTokenAtalho()
    const [[{ id }]]: any = await pool.query('SELECT UUID() AS id')
    await pool.query(
      'INSERT INTO atalho_tokens (id, user_id, name, token_hash, token_inicio) VALUES (?, ?, ?, ?, ?)',
      [id, req.userId, v.nome, hashTokenSessao(token), inicioDoToken(token)],
    )
    res.status(201).json({ id, name: v.nome, token })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// DELETE /api/integracoes/atalho/:id — revoga: o atalho passa a receber 401 na hora
atalhoTokensRouter.delete('/:id', async (req: Request, res: Response) => {
  try {
    const [r]: any = await pool.query('DELETE FROM atalho_tokens WHERE id = ? AND user_id = ?', [req.params.id, req.userId])
    if (!r.affectedRows) return res.status(404).json({ error: 'Atalho não encontrado' })
    res.json({ ok: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})
