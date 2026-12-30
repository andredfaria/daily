import pool from '../db'
import { sendWhatsAppText } from './waha'
import { pertoDoLimite } from './orcamentoGastos'
import { registrarAtividade } from './activityLog'
import { claimMessage, releaseMessageClaimIfUndelivered, claimKeyDia, claimKeyMes, ClaimKind } from './messageClaim'

function brl(v: number): string {
  return v.toLocaleString('pt-BR', { minimumFractionDigits: 2 })
}

// Limite é só de gastos avulsos. Conta é lembrete de vencimento e não tem
// limite: somá-las num "orçamento" disparava alerta com o total das contas.
async function enviarAlerta(userId: string, numero: string, kind: ClaimKind, refKey: string, msg: string): Promise<void> {
  if (!await claimMessage(userId, kind, refKey)) {
    void registrarAtividade({ userId, kind: 'msg_enviada', status: 'ignorado', ref: 'alerta_orcamento', error: 'trava já tomada' })
    return
  }

  try {
    await sendWhatsAppText(numero, msg, { userId, tipo: 'alerta_orcamento' })
  } catch (err) {
    await releaseMessageClaimIfUndelivered(userId, kind, refKey, err)
    throw err
  }
  console.log(`[budgetAlert] ${kind} enviado para ${userId}`)
}

export async function checkBudgetAlert(userId: string): Promise<void> {
  const [userRows]: any = await pool.query(
    'SELECT whatsapp_number, whatsapp_alerts_enabled, monthly_expense_budget_limit FROM users WHERE id = ? AND is_active = 1',
    [userId]
  )
  if (!userRows.length || !userRows[0].whatsapp_number) return
  const { whatsapp_number: numero, monthly_expense_budget_limit } = userRows[0]

  const now = new Date()
  const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  const lastOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0)

  if (monthly_expense_budget_limit != null) {
    const limite = Number(monthly_expense_budget_limit)
    const [[avulsos]]: any = await pool.query(
      'SELECT SUM(amount) AS total FROM expenses WHERE user_id = ? AND spent_on BETWEEN ? AND ?',
      [userId, firstOfMonth, lastOfMonth]
    )
    const total = Number(avulsos.total) || 0
    if (total > limite) {
      // Chave diária: um aviso por dia enquanto o limite estiver estourado.
      await enviarAlerta(userId, numero, 'expense_budget_alert', claimKeyDia(),
        `⚠️ *Alerta de Gastos — Rotina*\n\n` +
        `Seus gastos do dia a dia deste mês somam *R$ ${brl(total)}*, ` +
        `acima do limite de gastos de *R$ ${brl(limite)}*.`)
    } else if (pertoDoLimite(total, limite) && userRows[0].whatsapp_alerts_enabled) {
      // Chave mensal: é um aviso de aproximação, não uma cobrança diária.
      await enviarAlerta(userId, numero, 'expense_budget_warning', claimKeyMes(),
        `🔔 *Gastos perto do limite — Rotina*\n\n` +
        `Você já usou *${Math.round((total / limite) * 100)}%* do limite do mês: ` +
        `R$ ${brl(total)} de R$ ${brl(limite)}. Restam *R$ ${brl(limite - total)}*.`)
    }
  }
}
