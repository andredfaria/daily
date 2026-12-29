import { Router } from 'express'
import { v4 as uuidv4 } from 'uuid'
import pool from '../db'
import { authMiddleware } from '../middleware/auth'
import { rota } from '../middleware/rota'
import { registrarAtividade } from '../services/activityLog'
import { decidirAcessoAdmin, ehNumeroAdmin } from '../services/adminAccess'
import { apagarCookieSessao, gravarCookieSessao } from '../services/cookieSessao'
import { ErroHttp } from '../services/erroPublico'
import { conferirCodigo, lerTelefone, pedirCodigo } from '../services/otp'
import { criarSessao } from '../services/sessions'
import { buildPhoneCandidates, fetchWhatsAppName, resolveWhatsAppNumber } from '../services/waha'

const router = Router()

// POST /api/auth/request-otp  { phone }
router.post('/request-otp', rota(async (req, res) => {
  const { dev } = await pedirCodigo(lerTelefone(req.body?.phone), 'login')
  res.json({ success: true, message: dev ? 'Código gerado (dev bypass — veja o log do backend)' : 'Código enviado via WhatsApp' })
}))

// POST /api/auth/verify-otp  { phone, code }
// Abre a sessão no cookie HttpOnly; o token não sai na resposta.
router.post('/verify-otp', rota(async (req, res) => {
  const digits = lerTelefone(req.body?.phone)
  const falha = await conferirCodigo(digits, req.body?.code, 'login')
  if (falha) {
    void registrarAtividade({ kind: 'login_falha', status: 'falha', error: falha.motivo, meta: { telefone: digits.slice(-4) } })
    throw new ErroHttp(401, falha.mensagem)
  }

  // Resolve numero correto no WhatsApp (com ou sem o 9)
  let resolvedNumber = digits
  try {
    resolvedNumber = await resolveWhatsAppNumber(digits)
  } catch {
    // WAHA indisponível — fallback por variante de string
  }

  // Busca usuario por todos os candidatos: digits, resolved e variante com/sem 9
  const [userRows]: any = await pool.query(
    'SELECT * FROM users WHERE whatsapp_number IN (?) ORDER BY whatsapp_number = ? DESC LIMIT 1',
    [buildPhoneCandidates(digits, resolvedNumber), digits]
  )

  let user: any
  if (userRows.length) {
    user = userRows[0]
  } else {
    const newId = uuidv4()
    await pool.query(
      `INSERT INTO users (id, name, whatsapp_number, timezone, is_active) VALUES (?, NULL, ?, 'America/Sao_Paulo', TRUE)`,
      [newId, resolvedNumber]
    )
    const [newUserRows]: any = await pool.query('SELECT * FROM users WHERE id = ? LIMIT 1', [newId])
    user = newUserRows[0]
  }

  // Fetch WhatsApp name if not set
  if (user.name === null) {
    const name = await fetchWhatsAppName(resolvedNumber)
    if (name) {
      await pool.query('UPDATE users SET name = ? WHERE id = ?', [name, user.id])
      user.name = name
    }
  }

  // Fallback do admin: só aqui, com o número provado pelo OTP. Nunca em requisição comum.
  // O número do usuário escolhido tem de ser exatamente o provado pelo OTP.
  if (!user.is_admin && user.whatsapp_number === digits && ehNumeroAdmin(digits, process.env.ADMIN_WHATSAPP)) {
    try {
      await pool.query('UPDATE users SET is_admin = TRUE WHERE id = ?', [user.id])
      user.is_admin = 1
    } catch (err) {
      console.error('[auth] falha ao promover admin por ADMIN_WHATSAPP:', err)
    }
  }

  gravarCookieSessao(req, res, await criarSessao(user.id, req.headers['user-agent']))
  void registrarAtividade({ userId: user.id, kind: 'login', meta: { user_agent: req.headers['user-agent'] ?? null } })
  // Mesmo formato do /me: a tela usa limites e preferências logo depois de entrar.
  res.json({ user: { ...user, is_admin: decidirAcessoAdmin(user) } })
}))

// GET /api/auth/me
router.get('/me', authMiddleware, rota(async (req, res) => {
  const [rows]: any = await pool.query('SELECT * FROM users WHERE id = ? LIMIT 1', [req.userId])
  if (!rows.length) throw new ErroHttp(401, 'Usuário não encontrado')
  res.json({ ...rows[0], is_admin: decidirAcessoAdmin(rows[0]) })
}))

// POST /api/auth/cookie
// Quem entrou antes do cookie ainda tem o token da sessão no navegador: ele vem
// no Authorization, vira cookie e o app apaga a cópia. Sessão parada por 90 dias
// vence, então esta rota pode sair 90 dias depois do deploy.
router.post('/cookie', authMiddleware, rota(async (req, res) => {
  if (!req.sessaoPorCookie) gravarCookieSessao(req, res, req.headers.authorization!.slice('Bearer '.length))
  res.status(204).end()
}))

// POST /api/auth/logout — encerra a sessão deste dispositivo no servidor
router.post('/logout', authMiddleware, rota(async (req, res) => {
  await pool.query('DELETE FROM sessions WHERE id = ?', [req.sessionId])
  apagarCookieSessao(req, res)
  void registrarAtividade({ userId: req.userId, kind: 'logout' })
  res.json({ success: true })
}))

// GET /api/auth/sessions — dispositivos conectados
router.get('/sessions', authMiddleware, rota(async (req, res) => {
  const [rows]: any = await pool.query(
    `SELECT id, user_agent, created_at, last_used_at
       FROM sessions
      WHERE user_id = ? AND expires_at > NOW()
      ORDER BY last_used_at DESC`,
    [req.userId]
  )
  res.json(rows.map((r: any) => ({ ...r, current: r.id === req.sessionId })))
}))

// DELETE /api/auth/sessions — encerra todos os outros dispositivos
router.delete('/sessions', authMiddleware, rota(async (req, res) => {
  const [result]: any = await pool.query(
    'DELETE FROM sessions WHERE user_id = ? AND id <> ?',
    [req.userId, req.sessionId]
  )
  if (result.affectedRows > 0) {
    void registrarAtividade({ userId: req.userId, kind: 'logout', meta: { sessao_encerrada: 'outras', quantidade: result.affectedRows } })
  }
  res.json({ removed: result.affectedRows })
}))

// DELETE /api/auth/sessions/:id — encerra um dispositivo
router.delete('/sessions/:id', authMiddleware, rota(async (req, res) => {
  // user_id no WHERE: não dá para derrubar sessão de outra pessoa adivinhando o id
  const [result]: any = await pool.query('DELETE FROM sessions WHERE id = ? AND user_id = ?', [req.params.id, req.userId])
  if (!result.affectedRows) throw new ErroHttp(404, 'Sessão não encontrada')
  void registrarAtividade({ userId: req.userId, kind: 'logout', meta: { sessao_encerrada: req.params.id } })
  res.json({ success: true })
}))

export default router
