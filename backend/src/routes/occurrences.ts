import { Router, Request, Response } from 'express'
import axios from 'axios'
import pool from '../db'
import { validarValorReal } from '../services/billValidation'
import { marcarPaga, desmarcarPaga, registrarPagamento, ErroPagamento } from '../services/billPayment'
import { COM_DONO, COM_PAGADOR, contaVisivel, nomeDaConta } from '../services/contaVisivel'
import { variacaoDaOcorrencia } from '../services/variacaoContaStore'
import { formatDateSaoPaulo } from '../services/assetMath'
import { somarDias } from '../services/datas'

const router = Router()

// Cache simples em memória para status do WAHA (TTL 30s)
let wahaStatusCache: { connected: boolean; timestamp: number } | null = null
const WAHA_CACHE_TTL_MS = 30_000

async function checkWahaConnected(): Promise<boolean> {
  const now = Date.now()
  if (wahaStatusCache && (now - wahaStatusCache.timestamp) < WAHA_CACHE_TTL_MS) {
    return wahaStatusCache.connected
  }
  try {
    const session = process.env.WAHA_SESSION || 'default'
    const { data } = await axios.get(
      `${process.env.WAHA_URL || 'http://localhost:3000'}/api/sessions/${session}`,
      {
        headers: { 'X-Api-Key': process.env.WAHA_API_KEY || '' },
        timeout: 3000,
      }
    )
    const connected = data?.status === 'WORKING'
    wahaStatusCache = { connected, timestamp: now }
    return connected
  } catch {
    wahaStatusCache = { connected: false, timestamp: now }
    return false
  }
}

// GET /api/occurrences/stats  (antes de /:id para não colidir)
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const hoje = formatDateSaoPaulo(new Date())

    const [[billCount]]: any = await pool.query(
      `SELECT COUNT(*) AS active_bills FROM bills b WHERE b.is_active = 1 AND ${contaVisivel()}`,
      [req.userId, req.userId]
    )

    const [[dueWeek]]: any = await pool.query(
      `SELECT COUNT(*) AS due_this_week FROM bill_occurrences bo
       JOIN bills b ON b.id = bo.bill_id
       WHERE bo.due_date BETWEEN ? AND ? AND ${contaVisivel()} AND b.is_active = 1`,
      [hoje, somarDias(hoje, 7), req.userId, req.userId]
    )

    const waha_connected = await checkWahaConnected()

    res.json({
      active_bills: billCount.active_bills,
      due_this_week: dueWeek.due_this_week,
      waha_connected,
    })
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// GET /api/occurrences/upcoming
// Desativar a conta não apaga as ocorrências já geradas, então o filtro por
// is_active é o que tira a conta inativa dos próximos vencimentos da home.
// o.* traz paid_at, que a home usa para marcar o vencimento já pago.
// Os limites são datas de São Paulo: com a hora de agora, o que vence hoje
// (meia-noite) ficava de fora.
router.get('/upcoming', async (req: Request, res: Response) => {
  try {
    const days = Number(req.query.days) || 30
    const hoje = formatDateSaoPaulo(new Date())

    const [rows] = await pool.query(
      `SELECT o.*, ${nomeDaConta()} AS bill_name, b.amount AS bill_amount
       FROM bill_occurrences o
       JOIN bills b ON b.id = o.bill_id
       ${COM_DONO}
       WHERE o.due_date BETWEEN ? AND ? AND ${contaVisivel()} AND b.is_active = 1
       ORDER BY o.due_date ASC`,
      [req.userId, hoje, somarDias(hoje, days), req.userId, req.userId]
    )
    res.json(rows)
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// GET /api/occurrences
router.get('/', async (req: Request, res: Response) => {
  try {
    const { bill_id, from, to } = req.query
    const limit = Math.min(Math.max(Number(req.query.limit) || 200, 1), 500)
    const offset = Math.max(Number(req.query.offset) || 0, 0)
    // O primeiro parâmetro é do nome da conta, no SELECT.
    const conditions: string[] = [contaVisivel()]
    const values: any[] = [req.userId, req.userId, req.userId]

    if (bill_id) { conditions.push('o.bill_id = ?'); values.push(bill_id) }
    if (from) { conditions.push('o.due_date >= ?'); values.push(from) }
    if (to) { conditions.push('o.due_date <= ?'); values.push(to) }

    const where = `WHERE ${conditions.join(' AND ')}`
    values.push(limit, offset)

    const [rows] = await pool.query(
      `SELECT o.*, ${nomeDaConta()} AS bill_name
       FROM bill_occurrences o
       JOIN bills b ON b.id = o.bill_id
       ${COM_DONO}
       ${where}
       ORDER BY o.due_date DESC
       LIMIT ? OFFSET ?`,
      values
    )
    res.json(rows)
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// GET /api/occurrences/export?from=YYYY-MM-DD&to=YYYY-MM-DD
router.get('/export', async (req: Request, res: Response) => {
  try {
    const { bill_id, from, to } = req.query
    // O primeiro parâmetro é do nome da conta, no SELECT.
    const conditions: string[] = [contaVisivel()]
    const values: any[] = [req.userId, req.userId, req.userId]

    if (bill_id) { conditions.push('o.bill_id = ?'); values.push(bill_id) }
    if (from) { conditions.push('o.due_date >= ?'); values.push(from) }
    if (to) { conditions.push('o.due_date <= ?'); values.push(to) }

    const where = `WHERE ${conditions.join(' AND ')}`

    const [rows]: any = await pool.query(
      `SELECT o.due_date, ${nomeDaConta()} AS bill_name, o.amount
       FROM bill_occurrences o
       JOIN bills b ON b.id = o.bill_id
       ${COM_DONO}
       ${where}
       ORDER BY o.due_date DESC
       LIMIT 5000`,
      values
    )

    // Ponto e vírgula, e não vírgula: o valor sai em formato pt-BR ("1234,56") e
    // é esse o separador de lista que o Excel em português espera. Com vírgula,
    // o decimal do valor virava uma coluna extra e desalinhava a planilha toda.
    const SEP = ';'
    // Todo campo entre aspas (RFC 4180) — assim separador, aspas e quebra de
    // linha dentro do nome da conta não vazam para fora da célula.
    const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`

    const header = ['Conta', 'Valor (R$)', 'Vencimento'].map(cell).join(SEP)
    const csvRows = rows.map((r: any) => {
      const dueDate = r.due_date instanceof Date
        ? r.due_date.toISOString().slice(0, 10)
        : String(r.due_date).slice(0, 10)
      const amount = Number(r.amount).toFixed(2).replace('.', ',')
      return [cell(r.bill_name ?? ''), cell(amount), cell(dueDate)].join(SEP)
    })

    // CRLF é o fim de linha que o RFC 4180 pede e o Excel trata sem surpresa.
    const csv = [header, ...csvRows].join('\r\n')
    const filename = `rotina-historico-${formatDateSaoPaulo(new Date())}.csv`

    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.send('﻿' + csv) // BOM para Excel reconhecer UTF-8
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// GET /api/occurrences/:id
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const [rows]: any = await pool.query(
      `SELECT o.* FROM bill_occurrences o JOIN bills b ON b.id = o.bill_id WHERE o.id = ? AND ${contaVisivel()}`,
      [req.params.id, req.userId, req.userId]
    )
    if (!rows.length) return res.status(404).json({ error: 'Not found' })
    res.json(rows[0])
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

interface Vencimento { dono: string; bill_amount: string; is_fixed: number; paid_at: Date | null; pagador: string | null }

/** O vencimento, se a pessoa vê a conta. */
async function buscarVencimento(id: string, userId: string): Promise<Vencimento | undefined> {
  const [[vencimento]]: any = await pool.query(
    `SELECT b.user_id AS dono, b.amount AS bill_amount, b.is_fixed, o.paid_at, pg.user_id AS pagador
       FROM bill_occurrences o
       JOIN bills b ON b.id = o.bill_id
       ${COM_PAGADOR}
      WHERE o.id = ? AND ${contaVisivel()}`,
    [id, userId, userId]
  )
  return vencimento
}

/** Pagamento já feito só é corrigido ou desfeito por quem pagou ou por quem cadastrou a conta. */
const podeMudarPagamento = (v: Vencimento, userId: string): boolean =>
  !v.paid_at || v.dono === userId || v.pagador === userId
const PAGA_POR_OUTRA = 'Só quem pagou ou quem cadastrou a conta pode mudar este pagamento'

// PATCH /api/occurrences/:id — valor real do mês de uma conta variável.
// { amount: número } grava o valor real; { amount: null } volta para a estimativa.
router.patch('/:id', async (req: Request, res: Response) => {
  try {
    const r = validarValorReal(req.body?.amount)
    if ('erro' in r) return res.status(400).json({ error: r.erro })

    const vencimento = await buscarVencimento(req.params.id, req.userId!)
    if (!vencimento) return res.status(404).json({ error: 'Not found' })
    if (vencimento.is_fixed) {
      return res.status(400).json({ error: 'Conta fixa não tem valor por mês: altere o valor da própria conta' })
    }
    if (!podeMudarPagamento(vencimento, req.userId!)) return res.status(403).json({ error: PAGA_POR_OUTRA })

    const amount = r.valor ?? vencimento.bill_amount
    await pool.query(
      'UPDATE bill_occurrences SET amount = ?, amount_is_actual = ?, updated_at = ? WHERE id = ?',
      [amount, r.valor !== null ? 1 : 0, new Date(), req.params.id]
    )
    // Ocorrência já paga: o registro do pagamento acompanha o valor corrigido.
    await registrarPagamento(req.params.id)
    const [atualizada]: any = await pool.query(
      `SELECT id, bill_id, DATE_FORMAT(due_date, '%Y-%m-%d') AS due_date, amount, amount_is_actual
         FROM bill_occurrences WHERE id = ?`,
      [req.params.id]
    )
    // Voltar à estimativa não é um valor de verdade: não há o que comparar.
    const variacao = r.valor === null ? null : await variacaoDaOcorrencia(req.params.id, req.userId!)
    res.json({ ...atualizada[0], variacao })
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// POST /api/occurrences/:id/pagar — marca o vencimento como pago.
// { amount } é opcional na conta variável: sem valor mantém o amount e a
// estimativa atuais (marcar em um clique); com valor vira o valor real
// (amount_is_actual = 1). Na conta fixa é ignorado.
router.post('/:id/pagar', async (req: Request, res: Response) => {
  try {
    const bruto = req.body?.amount
    let amount: number | null = null
    if (bruto !== undefined && bruto !== null) {
      const r = validarValorReal(bruto)
      if ('erro' in r) return res.status(400).json({ error: r.erro })
      amount = r.valor
    }

    const vencimento = await buscarVencimento(req.params.id, req.userId!)
    if (!vencimento) return res.status(404).json({ error: 'Not found' })
    // Outra pessoa já tinha pago (a tela estava velha): o valor que ela informou
    // não muda, e a resposta diz quem foi em paid_by_name.
    if (vencimento.paid_at && vencimento.pagador !== req.userId) amount = null

    const paga = await marcarPaga(req.params.id, req.userId!, 'app', amount)
    res.json({ ...paga, variacao: await variacaoDaOcorrencia(paga.id, req.userId!) })
  } catch (err: any) {
    if (err instanceof ErroPagamento) {
      if (err.codigo === 'ja_paga_no_mes') return res.status(409).json({ error: err.message })
      return res.status(404).json({ error: 'Not found' })
    }
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// DELETE /api/occurrences/:id/pagar — desfaz o pagamento (o valor real fica).
router.delete('/:id/pagar', async (req: Request, res: Response) => {
  try {
    const vencimento = await buscarVencimento(req.params.id, req.userId!)
    if (!vencimento) return res.status(404).json({ error: 'Not found' })
    if (!podeMudarPagamento(vencimento, req.userId!)) return res.status(403).json({ error: PAGA_POR_OUTRA })
    res.json(await desmarcarPaga(req.params.id, req.userId!))
  } catch (err: any) {
    if (err instanceof ErroPagamento) return res.status(404).json({ error: 'Not found' })
    console.error(err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

export default router
