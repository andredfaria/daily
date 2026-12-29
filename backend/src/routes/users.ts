import { Router, Request, Response } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import pool from '../db'
import { rota } from '../middleware/rota'
import { registrarAtividade } from '../services/activityLog'
import { reactivateUserChecklists } from '../services/checklistDispatcher'
import { decidirAcessoAdmin } from '../services/adminAccess'
import { apagarPropriaConta } from '../services/apagarConta'
import { formatDateSaoPaulo } from '../services/assetMath'
import { ligarAssistente, situacaoDoAssistente } from '../services/assistenteWhatsapp'
import { apagarCookieSessao } from '../services/cookieSessao'
import { ErroHttp } from '../services/erroPublico'
import { backupCompleto, csvDoConjunto } from '../services/exportacao'
import { lerTelefone } from '../services/otp'
import { confirmarNumero, pedirTrocaDeNumero } from '../services/trocaDeNumero'
import { validarCorpo } from '../services/validacao'

const router = Router()

// GET /api/users/me
router.get('/me', async (req: Request, res: Response) => {
  try {
    const [rows]: any = await pool.query('SELECT * FROM users WHERE id = ? LIMIT 1', [req.userId])
    if (!rows.length) {
      return res.status(404).json({ error: 'Usuário não encontrado' })
    }
    res.json({ ...rows[0], is_admin: decidirAcessoAdmin(rows[0]) })
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// PATCH /api/users/me
router.patch('/me', async (req: Request, res: Response) => {
  try {
    const allowed = [
      'name', 'timezone', 'is_active',
      'notification_time', 'whatsapp_alerts_enabled',
      'default_days_before_alert',
      'summary_enabled', 'summary_day_of_week', 'monthly_expense_budget_limit', 'weekend_expense_goal',
      'weekend_goal_start_dow', 'weekend_goal_end_dow',
      'monthly_summary_enabled', 'bill_variation_alert_pct',
      'asset_alerts_enabled', 'asset_alert_hour',
      'onboarding_completed',
    ]
    const fields: string[] = []
    const values: any[] = []

    const [[current]]: any = await pool.query('SELECT is_active, whatsapp_number FROM users WHERE id = ?', [req.userId])
    const reactivating = req.body.is_active === true && !!current && !current.is_active

    // O número é a chave de entrada da conta: só muda com o código enviado a ele.
    if (req.body.whatsapp_number !== undefined && req.body.whatsapp_number !== current?.whatsapp_number) {
      return res.status(400).json({ error: 'Para trocar o número, confirme o código enviado a ele em Configurações › Perfil' })
    }

    for (const key of allowed) {
      if (req.body[key] === undefined) continue

      if (key === 'notification_time') {
        const h = Number(req.body[key])
        if (!Number.isInteger(h) || h < 0 || h > 23) {
          return res.status(400).json({ error: 'notification_time deve ser um inteiro entre 0 e 23' })
        }
        fields.push(`${key} = ?`)
        values.push(h)
        continue
      }

      if (key === 'asset_alert_hour') {
        if (req.body[key] === null || req.body[key] === '') {
          return res.status(400).json({ error: 'asset_alert_hour não pode ser nulo ou vazio' })
        }
        const h = Number(req.body[key])
        if (!Number.isInteger(h) || h < 0 || h > 23) {
          return res.status(400).json({ error: 'asset_alert_hour deve ser um inteiro entre 0 e 23' })
        }
        fields.push(`${key} = ?`)
        values.push(h)
        continue
      }

      if (key === 'default_days_before_alert') {
        const d = Number(req.body[key])
        if (!Number.isInteger(d) || d < 0 || d > 30) {
          return res.status(400).json({ error: 'default_days_before_alert deve ser um inteiro entre 0 e 30' })
        }
        fields.push(`${key} = ?`)
        values.push(d)
        continue
      }

      if (key === 'summary_day_of_week' || key === 'weekend_goal_start_dow' || key === 'weekend_goal_end_dow') {
        const dow = Number(req.body[key])
        if (!Number.isInteger(dow) || dow < 0 || dow > 6) {
          return res.status(400).json({ error: `${key} deve ser um inteiro entre 0 e 6` })
        }
        fields.push(`${key} = ?`)
        values.push(dow)
        continue
      }

      if (key === 'monthly_expense_budget_limit' || key === 'weekend_expense_goal') {
        const val = req.body[key]
        if (val === null || val === '') {
          fields.push(`${key} = ?`)
          values.push(null)
          continue
        }
        const num = Number(val)
        if (isNaN(num) || num < 0) {
          return res.status(400).json({ error: `${key} deve ser um número maior ou igual a zero` })
        }
        fields.push(`${key} = ?`)
        values.push(num)
        continue
      }

      if (key === 'bill_variation_alert_pct') {
        // null desliga o aviso de variação de conta.
        const pct = req.body[key]
        if (pct !== null && (!Number.isInteger(pct) || pct < 5 || pct > 200)) {
          return res.status(400).json({ error: 'O aviso de variação vai de 5% a 200%' })
        }
        fields.push(`${key} = ?`)
        values.push(pct)
        continue
      }

      if (key === 'timezone') {
        const tz = String(req.body[key])
        const validTimezones: string[] = (Intl as any).supportedValuesOf('timeZone')
        if (!validTimezones.includes(tz)) {
          return res.status(400).json({ error: `timezone inválido: "${tz}"` })
        }
        fields.push(`${key} = ?`)
        values.push(tz)
        continue
      }

      fields.push(`${key} = ?`)
      values.push(req.body[key])
    }

    if (fields.length) {
      fields.push('updated_at = ?')
      values.push(new Date())
      values.push(req.userId)
      await pool.query(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, values)
    }

    if (reactivating) {
      await reactivateUserChecklists(req.userId!)
    }

    const [rows]: any = await pool.query('SELECT * FROM users WHERE id = ? LIMIT 1', [req.userId])
    res.json(rows[0])
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// ─── Assistente do WhatsApp ────────────────────────────────────────────────

// GET /api/users/me/assistente — se existe neste servidor, se está ligado e o uso de hoje
router.get('/me/assistente', rota(async (req, res) => {
  res.json(await situacaoDoAssistente(req.userId!))
}))

// PUT /api/users/me/assistente  { ligado }
router.put('/me/assistente', validarCorpo(z.object({ ligado: z.boolean() })), rota(async (req, res) => {
  await ligarAssistente(req.userId!, req.body.ligado)
  res.json(await situacaoDoAssistente(req.userId!))
}))

// ─── Troca de número ───────────────────────────────────────────────────────

// Cada pedido manda uma mensagem para um número que a pessoa digitou.
const limiteDeNumero = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.userId ?? 'sem-usuario',
  message: { error: 'Muitos pedidos de troca de número. Tente de novo em 1 hora.' },
})

// POST /api/users/me/numero  { numero } — manda o código para o número novo
router.post('/me/numero', limiteDeNumero, rota(async (req, res) => {
  await pedirTrocaDeNumero(req.userId!, lerTelefone(req.body?.numero))
  res.json({ ok: true })
}))

// POST /api/users/me/numero/confirmar  { numero, codigo }
router.post('/me/numero/confirmar', rota(async (req, res) => {
  const numero = await confirmarNumero(req.userId!, lerTelefone(req.body?.numero), req.body?.codigo)
  res.json({ whatsapp_number: numero })
}))

// ─── Meus dados ────────────────────────────────────────────────────────────

const arquivo = (res: Response, nome: string, tipo: string): Response =>
  res.type(tipo).set('Content-Disposition', `attachment; filename="${nome}"`).set('Cache-Control', 'no-store')

// GET /api/users/me/exportar — tudo, em JSON
router.get('/me/exportar', rota(async (req, res) => {
  const backup = await backupCompleto(req.userId!)
  void registrarAtividade({ userId: req.userId, kind: 'dados_exportados', ref: 'backup' })
  arquivo(res, `rotina-backup-${formatDateSaoPaulo(new Date())}.json`, 'application/json').send(JSON.stringify(backup, null, 2))
}))

// GET /api/users/me/exportar/:conjunto — um assunto, em CSV
router.get('/me/exportar/:conjunto', rota(async (req, res) => {
  const { conjunto } = req.params
  const csv = await csvDoConjunto(req.userId!, conjunto)
  if (csv === null) throw new ErroHttp(404, 'Não existe exportação com esse nome')
  void registrarAtividade({ userId: req.userId, kind: 'dados_exportados', ref: conjunto })
  arquivo(res, `rotina-${conjunto}-${formatDateSaoPaulo(new Date())}.csv`, 'text/csv').send(csv)
}))

/** Palavra que a pessoa digita para apagar a conta. O app mostra a mesma. */
export const PALAVRA_PARA_APAGAR = 'APAGAR'

// DELETE /api/users/me  { confirmacao: 'APAGAR' }
router.delete('/me', rota(async (req, res) => {
  if (String(req.body?.confirmacao ?? '').trim().toUpperCase() !== PALAVRA_PARA_APAGAR) {
    throw new ErroHttp(400, `Digite ${PALAVRA_PARA_APAGAR} para confirmar`)
  }
  await apagarPropriaConta(req.userId!)
  apagarCookieSessao(req, res)
  res.status(204).end()
}))

export default router
