import { Router, Request, Response } from 'express'
import { v4 as uuidv4 } from 'uuid'
import pool from '../db'
import { generateOccurrencesForBill, regenerateOccurrencesForBill, aplicarValorDaConta, encerrarParceladas } from '../services/occurrenceGenerator'
import { encryptPix, decryptPix } from '../services/pixCrypto'
import { validarConta, camposAlterados } from '../services/billValidation'
import { carregarCategorias } from '../services/expenseCategoryStore'
import { ocorrenciasAtuaisDasContas } from '../services/billPayment'
import { COM_DONO, contaVisivel, primeiroNome } from '../services/contaVisivel'
import { CATEGORIA_RESERVA, ehPadrao } from '../services/expenseCategories'
import { esquecerLembretesDosOutros, grupoDe } from '../services/grupoStore'
import { corpoConta, corpoMetodoDePagamento, validarCorpo } from '../services/validacao'

const router = Router()

// Decifra pix_key de um método de pagamento antes de devolver ao dono.
function decryptMethod(m: any): any {
  if (!m) return m
  return { ...m, pix_key: decryptPix(m.pix_key) }
}

/** A conta como `userId` a vê: `shared` e, quando é de outra pessoa do grupo, o nome dela em `owner_name`. */
function paraQuemVe({ household_id, dono, ...conta }: any, userId: string): any {
  const deOutro = conta.user_id !== userId
  return {
    ...conta,
    // Categoria criada por quem cadastrou não existe para os outros.
    category: deOutro && conta.category && !ehPadrao(conta.category) ? CATEGORIA_RESERVA : conta.category,
    shared: household_id !== null,
    owner_name: deOutro ? dono : null,
  }
}

const SEM_GRUPO = 'Convide alguém em Configurações antes de compartilhar contas'

// GET /api/bills — as próprias e as compartilhadas do grupo (só as ativas)
router.get('/', async (req: Request, res: Response) => {
  try {
    const [rows]: any = await pool.query(
      `SELECT b.*, ${primeiroNome('dono')} AS dono FROM bills b ${COM_DONO}
        WHERE ${contaVisivel()} AND (b.is_active = 1 OR b.user_id = ?)
        ORDER BY b.created_at DESC`,
      [req.userId, req.userId, req.userId]
    )
    if (!rows.length) return res.json([])

    const billIds = rows.map((b: any) => b.id)
    const [methods]: any = await pool.query(
      'SELECT * FROM payment_methods WHERE bill_id IN (?)',
      [billIds]
    )

    const byBill: Record<string, any[]> = {}
    for (const m of methods) {
      if (!byBill[m.bill_id]) byBill[m.bill_id] = []
      byBill[m.bill_id].push(decryptMethod(m))
    }

    // Toda conta traz o vencimento atual (do mês corrente ou o próximo, em São
    // Paulo), com paid_at/paid_source para marcar como paga. Na variável é também
    // onde se informa o valor real. Parte do dia 1º para o vencimento que já
    // passou continuar editável até o mês virar.
    const atualPorConta = await ocorrenciasAtuaisDasContas(billIds, req.userId!)

    // Conta parcelada mostra o andamento ("1 de 3 pagas").
    const parceladas = rows.filter((b: any) => b.installments != null).map((b: any) => b.id)
    const pagasPorConta: Record<string, number> = {}
    if (parceladas.length) {
      const [pagas]: any = await pool.query(
        `SELECT bill_id, COUNT(*) AS pagas FROM bill_occurrences
          WHERE bill_id IN (?) AND paid_at IS NOT NULL GROUP BY bill_id`,
        [parceladas]
      )
      for (const p of pagas) pagasPorConta[p.bill_id] = Number(p.pagas)
    }

    res.json(rows.map((b: any) => ({
      ...paraQuemVe(b, req.userId!),
      payment_methods: byBill[b.id] ?? [],
      ocorrencia_atual: atualPorConta[b.id] ?? null,
      ...(b.installments != null ? { installments_paid: pagasPorConta[b.id] ?? 0 } : {}),
    })))
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// GET /api/bills/:id
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const [rows]: any = await pool.query('SELECT * FROM bills WHERE id = ? AND user_id = ?', [req.params.id, req.userId])
    if (!rows.length) return res.status(404).json({ error: 'Not found' })
    const bill = rows[0]
    const [methods]: any = await pool.query(
      'SELECT * FROM payment_methods WHERE bill_id = ?',
      [bill.id]
    )
    bill.payment_methods = methods.map(decryptMethod)
    res.json(paraQuemVe(bill, req.userId!))
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// Categoria da conta: a mesma lista dos gastos (padrão + criadas pelo usuário).
// Vazio limpa; chave que o usuário não tem é recusada em vez de virar "outro" calada.
async function lerCategoria(userId: string, valor: unknown): Promise<{ ok: true; valor: string | null } | { ok: false }> {
  if (valor === null || valor === '') return { ok: true, valor: null }
  if (typeof valor !== 'string') return { ok: false }
  const categorias = await carregarCategorias(userId)
  return categorias.some((c) => c.key === valor) ? { ok: true, valor } : { ok: false }
}

// POST /api/bills
router.post('/', validarCorpo(corpoConta), async (req: Request, res: Response) => {
  try {
    const {
      name, description, amount, recurrence_type,
      recurrence_day_of_month, recurrence_day_of_week,
      // O default acompanha o da coluna (NOT NULL DEFAULT 3): sem ele, um corpo
      // sem days_before_alert chegava como undefined no bind do mysql2 e quebrava.
      due_date, days_before_alert = 3, is_active = true, is_fixed = true, category,
      installments = null, shared = false,
    } = req.body

    // B4 — validação de campos obrigatórios (mesma regra do PATCH)
    const erro = validarConta({ ...req.body, days_before_alert, is_fixed })
    if (erro) return res.status(400).json({ error: erro })

    const cat = category === undefined ? { ok: true as const, valor: null } : await lerCategoria(req.userId!, category)
    if (!cat.ok) return res.status(400).json({ error: 'Categoria inválida' })

    const grupo = shared ? await grupoDe(req.userId!) : null
    if (shared && !grupo) return res.status(400).json({ error: SEM_GRUPO })

    const id = uuidv4()
    const now = new Date()

    await pool.query(
      `INSERT INTO bills
        (id, user_id, household_id, name, category, description, amount, is_fixed, recurrence_type,
         recurrence_day_of_month, recurrence_day_of_week, installments, due_date,
         days_before_alert, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id, req.userId, grupo,
        name, cat.valor, description ?? null, amount, is_fixed ? 1 : 0, recurrence_type,
        recurrence_day_of_month ?? null, recurrence_day_of_week ?? null,
        installments === '' ? null : installments,
        due_date ?? null, days_before_alert, is_active ? 1 : 0, now, now,
      ]
    )

    const [rows]: any = await pool.query('SELECT * FROM bills WHERE id = ?', [id])
    const bill = rows[0]

    // B6 — aguardar geração de ocorrências; em caso de falha, logar e avisar no body
    try {
      await generateOccurrencesForBill(id, {
        recurrence_type: bill.recurrence_type,
        recurrence_day_of_month: bill.recurrence_day_of_month,
        recurrence_day_of_week: bill.recurrence_day_of_week,
        due_date: bill.due_date,
        amount: bill.amount,
        installments: bill.installments,
      })
    } catch (err: any) {
      console.error('[bills] erro ao gerar ocorrências:', err.message)
      return res.status(201).json({ ...paraQuemVe(bill, req.userId!), _warning: 'Conta criada, mas falha ao gerar ocorrências. Verifique os logs.' })
    }

    res.status(201).json(paraQuemVe(bill, req.userId!))
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// PATCH /api/bills/:id
router.patch('/:id', validarCorpo(corpoConta), async (req: Request, res: Response) => {
  try {
    const allowed = [
      'name', 'category', 'description', 'amount', 'is_fixed', 'recurrence_type',
      'recurrence_day_of_month', 'recurrence_day_of_week',
      'due_date', 'days_before_alert', 'is_active', 'installments',
    ]
    const fields: string[] = []
    const values: any[] = []

    if (req.body.category !== undefined) {
      const cat = await lerCategoria(req.userId!, req.body.category)
      if (!cat.ok) return res.status(400).json({ error: 'Categoria inválida' })
      req.body.category = cat.valor
    }

    if (req.body.installments === '') req.body.installments = null

    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        fields.push(`${key} = ?`)
        values.push(req.body[key])
      }
    }

    const { shared } = req.body
    if (shared) {
      if (!(await grupoDe(req.userId!))) return res.status(400).json({ error: SEM_GRUPO })
      // Lido no próprio UPDATE: quem sai do grupo no mesmo instante não deixa a conta aberta para ele.
      fields.push('household_id = (SELECT hm.household_id FROM household_members hm WHERE hm.user_id = ?)')
      values.push(req.userId)
    } else if (shared !== undefined) {
      fields.push('household_id = NULL')
    }

    if (!fields.length) return res.status(400).json({ error: 'No fields to update' })

    // Precisa da linha atual antes de gravar: a validação é sobre o estado final
    // da conta, não sobre os campos soltos que vieram no corpo. Trocar só o
    // recurrence_type para 'weekly' sem mandar o dia da semana é inválido mesmo
    // com o corpo parecendo inofensivo.
    const [atuais]: any = await pool.query(
      'SELECT * FROM bills WHERE id = ? AND user_id = ?',
      [req.params.id, req.userId]
    )
    if (!atuais.length) return res.status(404).json({ error: 'Not found' })

    const erro = validarConta({ ...atuais[0], ...req.body })
    if (erro) return res.status(400).json({ error: erro })

    fields.push('updated_at = ?')
    values.push(new Date())
    values.push(req.params.id)
    values.push(req.userId)

    const [result] = await pool.query(`UPDATE bills SET ${fields.join(', ')} WHERE id = ? AND user_id = ?`, values)
    if ((result as any).affectedRows === 0) return res.status(404).json({ error: 'Not found' })

    const [rows]: any = await pool.query('SELECT * FROM bills WHERE id = ? AND user_id = ?', [req.params.id, req.userId])
    const updatedBill = rows[0]
    if (atuais[0].household_id && !updatedBill.household_id) await esquecerLembretesDosOutros(req.params.id)

    // Só mudança de data regera as ocorrências futuras (e perde o valor real já
    // informado nelas). Mudança de valor ou de fixa/variável só reescreve o
    // valor, preservando lembretes e o valor real da conta variável.
    const recurrenceChanged = camposAlterados(atuais[0], req.body,
      ['recurrence_type', 'recurrence_day_of_month', 'recurrence_day_of_week', 'due_date', 'installments']).length > 0
    const valorChanged = camposAlterados(atuais[0], req.body, ['amount', 'is_fixed']).length > 0
    if (!recurrenceChanged && valorChanged) {
      // Antes de responder: a tela relê os vencimentos logo em seguida.
      await aplicarValorDaConta(req.params.id, updatedBill.amount, !!updatedBill.is_fixed)
        .catch((err: any) => console.error('[bills] erro ao aplicar valor nas ocorrências:', err.message))
    }
    if (recurrenceChanged) {
      regenerateOccurrencesForBill(req.params.id, {
        recurrence_type: updatedBill.recurrence_type,
        recurrence_day_of_month: updatedBill.recurrence_day_of_month,
        recurrence_day_of_week: updatedBill.recurrence_day_of_week,
        due_date: updatedBill.due_date,
        amount: updatedBill.amount,
        installments: updatedBill.installments,
      })
        // Baixar o número de parcelas pode deixar a conta já quitada.
        .then(() => encerrarParceladas(req.params.id))
        .catch((err: any) => console.error('[bills] erro ao regenerar ocorrências:', err.message))
    }

    res.json(paraQuemVe(updatedBill, req.userId!))
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// DELETE /api/bills/:id
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const [result]: any = await pool.query('DELETE FROM bills WHERE id = ? AND user_id = ?', [req.params.id, req.userId])
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Not found' })
    res.status(204).send()
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// ─── Payment Methods ───────────────────────────────────────────

// GET /api/bills/:billId/payment-methods
router.get('/:billId/payment-methods', async (req: Request, res: Response) => {
  try {
    const [billRows]: any = await pool.query('SELECT id FROM bills WHERE id = ? AND user_id = ?', [req.params.billId, req.userId])
    if (!billRows.length) return res.status(404).json({ error: 'Conta não encontrada' })

    const [rows]: any = await pool.query(
      'SELECT * FROM payment_methods WHERE bill_id = ?',
      [req.params.billId]
    )
    res.json(rows.map(decryptMethod))
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// POST /api/bills/:billId/payment-methods
router.post('/:billId/payment-methods', validarCorpo(corpoMetodoDePagamento.required({ type: true })), async (req: Request, res: Response) => {
  try {
    const [billRows]: any = await pool.query('SELECT id FROM bills WHERE id = ? AND user_id = ?', [req.params.billId, req.userId])
    if (!billRows.length) return res.status(404).json({ error: 'Conta não encontrada' })

    const {
      type, pix_key_type, pix_key, pix_beneficiary, boleto_code, is_primary = false,
    } = req.body
    const id = uuidv4()

    await pool.query(
      `INSERT INTO payment_methods
        (id, bill_id, type, pix_key_type, pix_key, pix_beneficiary, boleto_code, is_primary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id, req.params.billId, type,
        pix_key_type ?? null, encryptPix(pix_key) ?? null, pix_beneficiary ?? null,
        boleto_code ?? null, is_primary ? 1 : 0, new Date(),
      ]
    )

    const [rows]: any = await pool.query(
      'SELECT * FROM payment_methods WHERE id = ?', [id]
    )
    res.status(201).json(decryptMethod(rows[0]))
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// PATCH /api/bills/:billId/payment-methods/:methodId
router.patch('/:billId/payment-methods/:methodId', validarCorpo(corpoMetodoDePagamento), async (req: Request, res: Response) => {
  try {
    const [billRows]: any = await pool.query('SELECT id FROM bills WHERE id = ? AND user_id = ?', [req.params.billId, req.userId])
    if (!billRows.length) return res.status(404).json({ error: 'Conta não encontrada' })

    const allowed = ['type', 'pix_key_type', 'pix_key', 'pix_beneficiary', 'boleto_code', 'is_primary']
    const fields: string[] = []
    const values: any[] = []

    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        fields.push(`${key} = ?`)
        values.push(key === 'pix_key' ? encryptPix(req.body[key]) : req.body[key])
      }
    }

    if (!fields.length) return res.status(400).json({ error: 'No fields to update' })

    values.push(req.params.methodId)
    values.push(req.params.billId)
    await pool.query(`UPDATE payment_methods SET ${fields.join(', ')} WHERE id = ? AND bill_id = ?`, values)

    const [rows]: any = await pool.query(
      'SELECT * FROM payment_methods WHERE id = ?', [req.params.methodId]
    )
    res.json(decryptMethod(rows[0]))
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// DELETE /api/bills/:billId/payment-methods/:methodId
router.delete('/:billId/payment-methods/:methodId', async (req: Request, res: Response) => {
  try {
    const [billRows]: any = await pool.query('SELECT id FROM bills WHERE id = ? AND user_id = ?', [req.params.billId, req.userId])
    if (!billRows.length) return res.status(404).json({ error: 'Conta não encontrada' })

    await pool.query('DELETE FROM payment_methods WHERE id = ? AND bill_id = ?', [req.params.methodId, req.params.billId])
    res.status(204).send()
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

export default router
