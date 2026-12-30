import { Router, Request, Response } from 'express'
import pool from '../db'
import { KINDS_ATIVIDADE, registrarAtividade } from '../services/activityLog'
import { lerIdsDoLote, motivoParaNaoApagar } from '../services/adminAccess'
import { apagarNaTransacao } from '../services/apagarConta'
import { inicioDoDiaSP, inicioDoMesSP, inicioDoProximoMesSP } from '../services/adminDatas'
import { usoDoMes } from '../services/cotaApiStore'
import { estadoGravado } from '../services/wahaMonitor'

const router = Router()

const KINDS: readonly string[] = KINDS_ATIVIDADE
const STATUS = ['ok', 'falha', 'ignorado']

function lerMeta(meta: any): any {
  if (typeof meta !== 'string') return meta ?? null
  try { return JSON.parse(meta) } catch { return null }
}

function linhaAtividade(r: any) {
  return { ...r, meta: lerMeta(r.meta) }
}

// Último acesso: maior entre o uso de sessão e os eventos acesso/login do log.
const SESSAO_MAX = `(SELECT MAX(s.last_used_at) FROM sessions s WHERE s.user_id = u.id)`
const LOG_MAX = `(SELECT MAX(a.created_at) FROM activity_log a WHERE a.user_id = u.id AND a.kind IN ('acesso','login'))`
// COALESCE cruzado: sem sentinela em texto, o resultado continua DATETIME (e NULL se não houver nada).
const ULTIMO_ACESSO = `GREATEST(COALESCE(${SESSAO_MAX}, ${LOG_MAX}), COALESCE(${LOG_MAX}, ${SESSAO_MAX}))`

// Usuário vazio: nenhum dado próprio, nem inativo (conta, gasto, ativo,
// checklist, meta ou categoria), fora de grupo de contas compartilhadas e parado — sem acesso e sem cadastro nos
// últimos 7 dias, para não pegar quem acabou de entrar e ainda vai configurar.
const CONDICAO_VAZIO = `
  NOT EXISTS (SELECT 1 FROM bills b WHERE b.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM expenses e WHERE e.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM assets x WHERE x.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM checklists c WHERE c.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM expense_goals g WHERE g.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM expense_categories k WHERE k.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM incomes r WHERE r.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM savings_goals s WHERE s.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM category_budgets o WHERE o.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM reminders l WHERE l.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM fixed_incomes f WHERE f.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM asset_operations p WHERE p.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM asset_dividends d WHERE d.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM allocation_targets t WHERE t.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM household_members h WHERE h.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM metrics m WHERE m.user_id = u.id)
  AND u.created_at < NOW() - INTERVAL 7 DAY
  AND COALESCE(${ULTIMO_ACESSO}, u.created_at) < NOW() - INTERVAL 7 DAY`

const COLUNAS_USUARIO = `
  u.id, u.name, u.whatsapp_number, u.created_at, u.is_admin,
  ${ULTIMO_ACESSO} AS ultimo_acesso,
  (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > NOW()) AS sessoes_ativas,
  (SELECT COUNT(*) FROM activity_log a WHERE a.user_id = u.id AND a.kind = 'login' AND a.created_at >= NOW() - INTERVAL 30 DAY) AS logins_30d,
  (SELECT COUNT(*) FROM activity_log a WHERE a.user_id = u.id AND a.kind = 'comando' AND a.created_at >= NOW() - INTERVAL 30 DAY) AS comandos_30d,
  (SELECT COUNT(*) FROM activity_log a WHERE a.user_id = u.id AND a.kind = 'msg_enviada' AND a.created_at >= NOW() - INTERVAL 30 DAY) AS mensagens_30d,
  (SELECT COUNT(*) FROM activity_log a WHERE a.user_id = u.id AND a.status = 'falha' AND a.created_at >= NOW() - INTERVAL 30 DAY) AS falhas_30d,
  (SELECT COUNT(*) FROM bills b WHERE b.user_id = u.id AND b.is_active = 1) AS contas_ativas,
  (SELECT COUNT(*) FROM expenses e WHERE e.user_id = u.id AND e.spent_on >= ? AND e.spent_on < ?) AS gastos_mes,
  (SELECT COUNT(*) FROM assets x WHERE x.user_id = u.id AND x.is_active = 1) AS ativos,
  (SELECT COUNT(*) FROM checklists c WHERE c.user_id = u.id AND c.is_active = 1) AS checklists,
  (${CONDICAO_VAZIO}) AS vazio`

const SELECT_ATIVIDADE = `
  SELECT a.id, a.user_id, u.name AS user_name, u.whatsapp_number AS user_whatsapp, a.kind, a.status, a.ref, a.detail, a.error, a.meta, a.created_at
  FROM activity_log a LEFT JOIN users u ON u.id = a.user_id`

// Limites do mês de São Paulo para o `gastos_mes` (spent_on é DATE).
const paramsMes = () => [inicioDoMesSP(), inicioDoProximoMesSP()]

// GET /api/admin/overview?horas=24
router.get('/overview', async (req: Request, res: Response) => {
  try {
    const horas = Math.min(Math.max(parseInt(String(req.query.horas), 10) || 24, 1), 24 * 90)
    const eu = req.userId as string

    // Usuários ativos numa janela: sessão usada ou acesso/login no log, sem admins.
    const ativosEm = (intervalo: string) => `
      SELECT COUNT(*) AS total FROM users u
      WHERE u.is_admin = 0 AND u.id <> ?
        AND ${ULTIMO_ACESSO} >= NOW() - INTERVAL ${intervalo}`

    const [falhas, a24, a7, a30, enviadas, ultimas] = await Promise.all([
      pool.query(
        `SELECT kind, ref, COUNT(*) AS total FROM activity_log
         WHERE status = 'falha' AND created_at >= NOW() - INTERVAL ? HOUR
         GROUP BY kind, ref ORDER BY total DESC`,
        [horas]),
      pool.query(ativosEm('24 HOUR'), [eu]),
      pool.query(ativosEm('7 DAY'), [eu]),
      pool.query(ativosEm('30 DAY'), [eu]),
      pool.query(
        `SELECT COUNT(*) AS total FROM activity_log
         WHERE kind = 'msg_enviada' AND status = 'ok' AND created_at >= ?`, [inicioDoDiaSP()]),
      pool.query(
        `${SELECT_ATIVIDADE} WHERE a.status = 'falha' ORDER BY a.id DESC LIMIT 20`),
    ])

    res.json({
      falhasPorTipo: (falhas[0] as any[]).map(r => ({ kind: r.kind, ref: r.ref, total: Number(r.total) })),
      ativos: {
        h24: Number((a24[0] as any)[0].total),
        d7: Number((a7[0] as any)[0].total),
        d30: Number((a30[0] as any)[0].total),
      },
      enviadasHoje: Number((enviadas[0] as any)[0].total),
      ultimasFalhas: (ultimas[0] as any[]).map(linhaAtividade),
    })
  } catch (err: any) {
    console.error('[admin] overview:', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// GET /api/admin/saude?dias=7
// Saúde dos envios: placar por tipo de mensagem, o que espera reenvio, o que
// ficou sem confirmação (trava mantida depois de timeout ou 5xx), a sessão do
// WhatsApp, a duração dos últimos ticks e o uso das APIs de cotação.
router.get('/saude', async (req: Request, res: Response) => {
  try {
    const dias = Math.min(Math.max(parseInt(String(req.query.dias), 10) || 7, 1), 90)
    const [sessao, cotas, [envios], [fila], [lembretes], [indefinidos], [ticks]]: any = await Promise.all([
      estadoGravado(),
      usoDoMes(),
      pool.query(
        `SELECT ref AS tipo,
                SUM(status = 'ok') AS ok, SUM(status = 'falha') AS falha, SUM(status = 'ignorado') AS ignorado,
                MAX(IF(status = 'falha', created_at, NULL)) AS ultima_falha
           FROM activity_log
          WHERE kind = 'msg_enviada' AND created_at >= NOW() - INTERVAL ? DAY
          GROUP BY ref ORDER BY falha DESC, ok DESC`, [dias]),
      pool.query(
        `SELECT r.id, r.kind, r.attempts, r.next_attempt_at, r.last_error, u.name AS user_name
           FROM message_retries r JOIN users u ON u.id = r.user_id
          ORDER BY r.next_attempt_at LIMIT 50`),
      pool.query(
        `SELECT n.id, n.attempts, n.next_attempt_at, n.error_detail AS last_error, u.name AS user_name
           FROM notifications n JOIN users u ON u.id = n.user_id
          WHERE n.status = 'failed' AND n.next_attempt_at IS NOT NULL
          ORDER BY n.next_attempt_at LIMIT 50`),
      pool.query(
        `SELECT c.id, c.kind, c.undefined_at, c.last_error, u.name AS user_name
           FROM message_claims c JOIN users u ON u.id = c.user_id
          WHERE c.undefined_at >= NOW() - INTERVAL ? DAY
          ORDER BY c.undefined_at DESC LIMIT 50`, [dias]),
      pool.query('SELECT tick_key, ran_at, duration_ms FROM scheduler_ticks ORDER BY tick_key DESC LIMIT 24'),
    ])
    res.json({
      sessao,
      cotas,
      envios: envios.map((r: any) => ({
        tipo: r.tipo, ok: Number(r.ok), falha: Number(r.falha), ignorado: Number(r.ignorado), ultima_falha: r.ultima_falha,
      })),
      reenvios: [...fila, ...lembretes.map((l: any) => ({ ...l, kind: 'lembrete_conta' }))],
      indefinidos,
      ticks,
    })
  } catch (err: any) {
    console.error('[admin] saude:', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// GET /api/admin/users
router.get('/users', async (_req: Request, res: Response) => {
  try {
    const [rows]: any = await pool.query(
      `SELECT ${COLUNAS_USUARIO} FROM users u ORDER BY ultimo_acesso DESC`, paramsMes())
    res.json(rows)
  } catch (err: any) {
    console.error('[admin] users:', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// GET /api/admin/users/:id
router.get('/users/:id', async (req: Request, res: Response) => {
  try {
    const [[usuarios], [sessoes]]: any = await Promise.all([
      pool.query(
        `SELECT ${COLUNAS_USUARIO}, u.whatsapp_alerts_enabled, u.notification_time, u.summary_enabled
         FROM users u WHERE u.id = ? LIMIT 1`, [...paramsMes(), req.params.id]),
      pool.query(
        `SELECT id, user_agent, created_at, last_used_at FROM sessions
         WHERE user_id = ? AND expires_at > NOW() ORDER BY last_used_at DESC`, [req.params.id]),
    ])
    const usuario = usuarios[0]
    if (!usuario) return res.status(404).json({ error: 'Usuário não encontrado' })
    res.json({ ...usuario, sessoes })
  } catch (err: any) {
    console.error('[admin] user:', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// DELETE /api/admin/users/:id
// Apaga o usuário e tudo que é dele. Contas (com vencimentos, lembretes e
// pagamentos), checklists, ativos (com snapshots), gastos, categorias, metas,
// sessões e travas de envio saem pelo ON DELETE CASCADE. O activity_log é
// SET NULL e os códigos OTP são por telefone, então esses dois vão à mão.
router.delete('/users/:id', async (req: Request, res: Response) => {
  const eu = req.userId as string
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const [rows]: any = await conn.query(
      'SELECT id, name, whatsapp_number, is_admin FROM users WHERE id = ? LIMIT 1 FOR UPDATE',
      [req.params.id])
    const alvo = rows[0] ?? null
    const bloqueio = motivoParaNaoApagar(alvo, eu)
    if (bloqueio) {
      await conn.rollback()
      return res.status(bloqueio.status).json({ error: bloqueio.erro })
    }

    await apagarNaTransacao(conn, alvo)
    await conn.commit()

    // Fica no nome de quem apagou; do apagado só o nome, sem o número.
    void registrarAtividade({
      userId: eu, kind: 'usuario_apagado', ref: alvo.name ?? 'sem nome',
    })
    res.status(204).end()
  } catch (err: any) {
    await conn.rollback().catch(() => {})
    console.error('[admin] apagar usuário:', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  } finally {
    conn.release()
  }
})

// POST /api/admin/users/apagar-vazios  { ids: string[] }
// Apaga em lote os usuários vazios que o admin viu na lista. A condição de
// vazio é conferida de novo aqui, com as linhas travadas: quem ganhou dado ou
// acessou depois que a lista carregou é pulado, não apagado.
router.post('/users/apagar-vazios', async (req: Request, res: Response) => {
  const ids = lerIdsDoLote(req.body)
  if (!ids) return res.status(400).json({ error: 'Lista de usuários inválida' })
  const eu = req.userId as string
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const [rows]: any = await conn.query(
      `SELECT u.id, u.name, u.whatsapp_number, u.is_admin FROM users u
       WHERE u.id IN (?) AND ${CONDICAO_VAZIO} FOR UPDATE`,
      [ids])
    const alvos = (rows as any[]).filter(r => !motivoParaNaoApagar(r, eu))
    for (const alvo of alvos) await apagarNaTransacao(conn, alvo)
    await conn.commit()

    for (const alvo of alvos) {
      void registrarAtividade({ userId: eu, kind: 'usuario_apagado', ref: alvo.name ?? 'sem nome' })
    }
    res.json({ apagados: alvos.length, pulados: ids.length - alvos.length })
  } catch (err: any) {
    await conn.rollback().catch(() => {})
    console.error('[admin] apagar vazios:', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  } finally {
    conn.release()
  }
})

// GET /api/admin/activity?user_id=&kind=a,b&status=&antes_de=&limite=50
router.get('/activity', async (req: Request, res: Response) => {
  try {
    const limite = Math.min(Math.max(parseInt(String(req.query.limite), 10) || 50, 1), 200)
    const where: string[] = []
    const params: any[] = []

    if (typeof req.query.user_id === 'string' && req.query.user_id) {
      where.push('a.user_id = ?'); params.push(req.query.user_id)
    }
    if (typeof req.query.kind === 'string' && req.query.kind) {
      const kinds = req.query.kind.split(',').map(k => k.trim()).filter(k => KINDS.includes(k))
      if (kinds.length) {
        where.push(`a.kind IN (${kinds.map(() => '?').join(',')})`); params.push(...kinds)
      }
    }
    if (typeof req.query.status === 'string' && STATUS.includes(req.query.status)) {
      where.push('a.status = ?'); params.push(req.query.status)
    }
    const antes = parseInt(String(req.query.antes_de), 10)
    if (antes > 0) { where.push('a.id < ?'); params.push(antes) }

    const [rows]: any = await pool.query(
      `${SELECT_ATIVIDADE} ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY a.id DESC LIMIT ?`,
      [...params, limite + 1])

    const temMais = rows.length > limite
    const itens = rows.slice(0, limite).map(linhaAtividade)
    res.json({ itens, proximo: temMais ? itens[itens.length - 1].id : null })
  } catch (err: any) {
    console.error('[admin] activity:', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

export default router
