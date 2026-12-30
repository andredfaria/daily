import { Router, Request, Response } from 'express'
import { v4 as uuidv4 } from 'uuid'
import pool from '../db'
import { sendDailyPoll, getTodaySaoPaulo, retomarChecklist, EnqueteIndisponivelError } from '../services/checklistDispatcher'
import { validarHoraLembrete } from '../services/checklistReminderTexto'
import { pausadoPorInatividade } from '../services/checklistInactivity'
import { computeItemStats, computeItemStreaks } from '../services/checklistStats'
import { computeConsistency, constanciaZerada, PollResumo } from '../services/checklistConsistency'
import { marcarNoDia } from '../services/checklistDia'
import { progressoSemanal } from '../services/metaSemanal'
import { nomeDaCopia } from '../services/checklistDuplicate'
import { relogioSP, somarDias } from '../services/datas'
import { mensagemErroWaha } from '../services/erroPublico'
import { lerListaJson } from '../services/whatsappCommands'
import {
  aindaHoje,
  getDayOfWeekSaoPaulo,
  itensAtivosNoDia,
  contarDiasComEnvioNaJanela,
  normalizarDias,
  MINIMO_ITENS_ENQUETE,
  MINIMO_ITENS_ENVIO,
} from '../services/checklistRecurrence'

const router = Router()

// -------- Helpers --------

const CAMPOS_CHECKLIST = 'id, user_id, name, send_time, reminder_hour, recurrence_type, recurrence_days, timezone, is_active, consecutive_misses, created_at, updated_at'
const CAMPOS_ITEM = 'id, checklist_id, text, sort_order, recurrence_type, recurrence_days, send_hour, weekly_goal'
const INSERIR_ITENS = 'INSERT INTO checklist_items (id, checklist_id, text, sort_order, recurrence_type, recurrence_days, send_hour, weekly_goal) VALUES ?'

// O contador interno não sai na API; sai só a conclusão "pausado por falta de
// resposta", que a tela usa para explicar a pausa e oferecer "Retomar".
function formatarChecklist(row: any) {
  const { consecutive_misses, ...resto } = row
  return { ...resto, paused_by_inactivity: pausadoPorInatividade(row.is_active, consecutive_misses) }
}

function formatarItem(row: any) {
  return {
    ...row,
    recurrence_type: row.recurrence_type || 'inherit',
    recurrence_days: normalizarDias(row.recurrence_days),
  }
}

interface ItemPayload {
  text: string
  recurrence_type: 'inherit' | 'daily' | 'weekdays' | 'custom'
  recurrence_days: number[] | null
  /** Horário próprio (0 a 23); null = o do checklist. */
  send_hour: number | null
  /** Vezes por semana que a pessoa quer cumprir; null = sem meta semanal. */
  weekly_goal: number | null
}

type RecorrenciaNormalizada =
  | { recurrence_type: ItemPayload['recurrence_type']; recurrence_days: number[] | null }
  | { erro: string }

// Uma meta pode herdar os dias do checklist (padrão) ou ter os próprios.
function normalizarRecorrenciaDoItem(raw: any): RecorrenciaNormalizada {
  const tipo = raw?.recurrence_type
  if (tipo === undefined || tipo === null || tipo === 'inherit') {
    return { recurrence_type: 'inherit', recurrence_days: null }
  }
  if (tipo === 'daily' || tipo === 'weekdays') {
    return { recurrence_type: tipo, recurrence_days: null }
  }
  if (tipo === 'custom') {
    const dias = normalizarDias(raw?.recurrence_days)
    if (!dias || dias.length === 0) {
      return { erro: 'Escolha ao menos um dia da semana para as metas personalizadas.' }
    }
    return { recurrence_type: 'custom', recurrence_days: dias }
  }
  return { erro: 'Recorrência de meta inválida.' }
}

/** Inteiro opcional dentro da faixa; undefined = valor inválido. */
function inteiroOpcional(valor: unknown, min: number, max: number): number | null | undefined {
  if (valor === undefined || valor === null || valor === '') return null
  const n = Number(valor)
  return Number.isInteger(n) && n >= min && n <= max ? n : undefined
}

function validarItens(items: any): { erro?: string; itens?: ItemPayload[] } {
  if (!Array.isArray(items) || items.length < 2 || items.length > 12) {
    return { erro: 'Checklist deve ter entre 2 e 12 itens.' }
  }

  const normalizados: ItemPayload[] = []
  for (const raw of items) {
    const text = typeof raw?.text === 'string' ? raw.text.trim() : ''
    const recorrencia = normalizarRecorrenciaDoItem(raw)
    if ('erro' in recorrencia) return { erro: recorrencia.erro }
    const send_hour = inteiroOpcional(raw?.send_hour, 0, 23)
    const weekly_goal = inteiroOpcional(raw?.weekly_goal, 1, 7)
    if (send_hour === undefined) return { erro: 'Horário da meta inválido: use de 0 a 23.' }
    if (weekly_goal === undefined) return { erro: 'Meta por semana inválida: use de 1 a 7.' }
    if (text) normalizados.push({ text, ...recorrencia, send_hour, weekly_goal })
  }

  if (normalizados.length < 2 || normalizados.length > 12) {
    return { erro: 'Checklist deve ter entre 2 e 12 itens com texto.' }
  }
  if (new Set(normalizados.map((i) => i.text.toLowerCase())).size !== normalizados.length) {
    return { erro: 'Itens duplicados não são permitidos.' }
  }
  return { itens: normalizados }
}

function valoresDosItens(itens: ItemPayload[], checklistId: string): any[][] {
  return itens.map((item, i) => [
    uuidv4(),
    checklistId,
    item.text,
    i,
    item.recurrence_type,
    item.recurrence_days ? JSON.stringify(item.recurrence_days) : null,
    item.send_hour,
    item.weekly_goal,
  ])
}

function dataISO(valor: any): string | null {
  if (!valor) return null
  return valor instanceof Date ? valor.toISOString().slice(0, 10) : String(valor).slice(0, 10)
}

async function getAllChecklists(userId: string) {
  const [rows]: any = await pool.query(
    `SELECT ${CAMPOS_CHECKLIST} FROM checklists WHERE user_id = ? ORDER BY created_at ASC`,
    [userId],
  )
  return (rows as any[]).map(formatarChecklist)
}

async function getChecklistById(id: string, userId: string) {
  const [rows]: any = await pool.query(
    `SELECT ${CAMPOS_CHECKLIST} FROM checklists WHERE id = ? AND user_id = ?`,
    [id, userId],
  )
  if (!rows.length) return null
  return formatarChecklist(rows[0])
}

async function getMostRecentChecklist(userId: string) {
  const [rows]: any = await pool.query(
    `SELECT c.id, c.user_id, c.name, c.send_time, c.recurrence_type, c.recurrence_days, c.timezone, c.is_active, c.created_at, c.updated_at
     FROM checklists c
     LEFT JOIN checklist_daily_polls cdp ON cdp.checklist_id = c.id
     WHERE c.user_id = ?
     GROUP BY c.id
     ORDER BY MAX(cdp.poll_date) DESC, c.created_at ASC
     LIMIT 1`,
    [userId],
  )
  if (!rows.length) return null
  return rows[0]
}

async function getItems(checklistId: string) {
  const [rows]: any = await pool.query(
    `SELECT ${CAMPOS_ITEM} FROM checklist_items WHERE checklist_id = ? ORDER BY sort_order ASC`,
    [checklistId],
  )
  return rows.map(formatarItem)
}

// -------- GET /api/checklists - retorna todos os checklists do usuário --------
router.get('/', async (req: Request, res: Response) => {
  try {
    const checklists = await getAllChecklists(req.userId!)
    for (const c of checklists) {
      c.items = await getItems(c.id)
    }
    res.json(checklists)
  } catch (err: any) {
    console.error('[checklists] GET /', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// -------- POST /api/checklists - cria checklist com itens --------
router.post('/', async (req: Request, res: Response) => {
  try {
    const { name, send_time, timezone, recurrence_type, recurrence_days, items } = req.body

    const validacao = validarItens(items)
    if (validacao.erro) return res.status(400).json({ error: validacao.erro })

    const lembrete = validarHoraLembrete(req.body.reminder_hour, Number(send_time ?? 9))
    if ('erro' in lembrete) return res.status(400).json({ error: lembrete.erro })

    const rType = recurrence_type || 'daily'
    const rDays = recurrence_days ? JSON.stringify(recurrence_days) : null

    const checklistId = uuidv4()
    await pool.query(
      'INSERT INTO checklists (id, user_id, name, send_time, reminder_hour, recurrence_type, recurrence_days, timezone) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [checklistId, req.userId!, name || 'Checklist Diário', send_time ?? 9, lembrete.hora, rType, rDays, timezone || 'America/Sao_Paulo'],
    )

    await pool.query(
      INSERIR_ITENS,
      [valoresDosItens(validacao.itens!, checklistId)],
    )

    const checklist = await getChecklistById(checklistId, req.userId!)
    checklist.items = await getItems(checklistId)
    res.status(201).json(checklist)
  } catch (err: any) {
    console.error('[checklists] POST /', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// -------- POST /api/checklists/:id/duplicate - cria uma cópia sem histórico --------
// Copia configuração e metas (inclusive recorrência própria de cada meta). A
// cópia nasce ativa e sem enquetes/histórico: não herda pausa nem respostas.
router.post('/:id/duplicate', async (req: Request, res: Response) => {
  const conn = await pool.getConnection()
  try {
    const userId = req.userId!
    const [origemRows]: any = await conn.query(
      `SELECT id, name, send_time, reminder_hour, recurrence_type, recurrence_days, timezone
         FROM checklists WHERE id = ? AND user_id = ?`,
      [req.params.id, userId],
    )
    if (!origemRows.length) return res.status(404).json({ error: 'Checklist não encontrado.' })
    const origem = origemRows[0]

    const [itensRows]: any = await conn.query(
      `SELECT text, sort_order, recurrence_type, recurrence_days, send_hour, weekly_goal
         FROM checklist_items WHERE checklist_id = ? ORDER BY sort_order ASC`,
      [req.params.id],
    )
    const [nomesRows]: any = await conn.query(
      'SELECT name FROM checklists WHERE user_id = ?',
      [userId],
    )
    const nome = nomeDaCopia(origem.name, nomesRows.map((r: any) => r.name))
    const novoId = uuidv4()
    const diasChecklist = normalizarDias(origem.recurrence_days)
    const valoresItens = itensRows.map((item: any, i: number) => {
      const diasItem = normalizarDias(item.recurrence_days)
      return [
        uuidv4(),
        novoId,
        item.text,
        item.sort_order ?? i,
        item.recurrence_type || 'inherit',
        diasItem ? JSON.stringify(diasItem) : null,
        item.send_hour,
        item.weekly_goal,
      ]
    })

    await conn.beginTransaction()
    try {
      await conn.query(
        'INSERT INTO checklists (id, user_id, name, send_time, reminder_hour, recurrence_type, recurrence_days, timezone) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [
          novoId,
          userId,
          nome,
          origem.send_time,
          origem.reminder_hour,
          origem.recurrence_type || 'daily',
          diasChecklist ? JSON.stringify(diasChecklist) : null,
          origem.timezone || 'America/Sao_Paulo',
        ],
      )
      if (valoresItens.length > 0) {
        await conn.query(
          INSERIR_ITENS,
          [valoresItens],
        )
      }
      await conn.commit()
    } catch (err) {
      await conn.rollback()
      throw err
    }

    const checklist = await getChecklistById(novoId, userId)
    checklist.items = await getItems(novoId)
    res.status(201).json(checklist)
  } catch (err: any) {
    console.error('[checklists] POST /:id/duplicate', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  } finally {
    conn.release()
  }
})

// -------- PUT /api/checklists/:id - atualiza checklist e itens --------
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const [ownership]: any = await pool.query(
      'SELECT id, send_time, reminder_hour FROM checklists WHERE id = ? AND user_id = ?',
      [req.params.id, req.userId!],
    )
    if (!ownership.length) return res.status(404).json({ error: 'Checklist não encontrado.' })

    const { name, send_time, timezone, recurrence_type, recurrence_days, items, is_active } = req.body

    let itensValidados: ItemPayload[] | undefined
    if (items) {
      const validacao = validarItens(items)
      if (validacao.erro) return res.status(400).json({ error: validacao.erro })
      itensValidados = validacao.itens
    }

    // Mudar só a hora de envio também pode deixar o lembrete para trás.
    const { reminder_hour } = req.body
    if (reminder_hour !== undefined || send_time !== undefined) {
      const lembrete = validarHoraLembrete(
        reminder_hour === undefined ? ownership[0].reminder_hour : reminder_hour,
        Number(send_time ?? ownership[0].send_time),
      )
      if ('erro' in lembrete) return res.status(400).json({ error: lembrete.erro })
    }

    const updates: string[] = []
    const values: any[] = []
    if (reminder_hour !== undefined) { updates.push('reminder_hour = ?'); values.push(reminder_hour === '' ? null : reminder_hour) }
    if (name !== undefined) { updates.push('name = ?'); values.push(name) }
    if (send_time !== undefined) { updates.push('send_time = ?'); values.push(send_time) }
    if (timezone !== undefined) { updates.push('timezone = ?'); values.push(timezone) }
    if (recurrence_type !== undefined) { updates.push('recurrence_type = ?'); values.push(recurrence_type) }
    if (recurrence_days !== undefined) { updates.push('recurrence_days = ?'); values.push(JSON.stringify(recurrence_days)) }
    // Reativar passa por retomarChecklist (mesma regra do POST /:id/resume);
    // aqui só a desativação vira coluna.
    if (is_active === false) {
      updates.push('is_active = 0')
    }

    if (is_active === true) await retomarChecklist(req.params.id)

    const hasChanges = updates.length > 0 || !!itensValidados
    if (hasChanges) {
      updates.push('updated_at = NOW()')
      values.push(req.params.id)
      await pool.query(`UPDATE checklists SET ${updates.join(', ')} WHERE id = ?`, values)
    }

    if (itensValidados) {
      await pool.query('DELETE FROM checklist_items WHERE checklist_id = ?', [req.params.id])
      await pool.query(
        INSERIR_ITENS,
        [valoresDosItens(itensValidados, req.params.id)],
      )
    }

    const checklist = await getChecklistById(req.params.id, req.userId!)
    checklist.items = await getItems(req.params.id)
    res.json(checklist)
  } catch (err: any) {
    console.error('[checklists] PUT /:id', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// -------- DELETE /api/checklists/:id --------
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const [ownership]: any = await pool.query(
      'SELECT id FROM checklists WHERE id = ? AND user_id = ?',
      [req.params.id, req.userId!],
    )
    if (!ownership.length) return res.status(404).json({ error: 'Checklist não encontrado.' })

    await pool.query('DELETE FROM checklists WHERE id = ?', [req.params.id])
    res.status(204).send()
  } catch (err: any) {
    console.error('[checklists] DELETE /:id', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// -------- DELETE /api/checklists/:id/history - limpa o histórico de polls --------
// Apaga todos os checklist_daily_polls do checklist (incluindo o de hoje),
// mantendo o checklist e seus itens intactos.
router.delete('/:id/history', async (req: Request, res: Response) => {
  try {
    const [ownership]: any = await pool.query(
      'SELECT id FROM checklists WHERE id = ? AND user_id = ?',
      [req.params.id, req.userId!],
    )
    if (!ownership.length) return res.status(404).json({ error: 'Checklist não encontrado.' })

    const [result]: any = await pool.query(
      'DELETE FROM checklist_daily_polls WHERE checklist_id = ?',
      [req.params.id],
    )
    await pool.query('UPDATE checklists SET consecutive_misses = 0, last_miss_poll_date = NULL WHERE id = ?', [req.params.id])
    res.json({ deleted: result.affectedRows ?? 0 })
  } catch (err: any) {
    console.error('[checklists] DELETE /:id/history', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// GET /api/checklists/polls
// Query params:
//   upcoming=true  — poll de hoje com status=pending (inclui itens)
//   history=true   — últimos 30 polls enviados/concluídos (inclui itens e selected_options)
// Sempre retorna array. upcoming=true retorna [] ou [poll].
router.get('/polls', async (req: Request, res: Response) => {
  try {
    const { upcoming, history } = req.query

    let condition: string
    if (upcoming === 'true') {
      condition = "cdp.poll_date = ? AND cdp.status = 'pending'"
    } else if (history === 'true') {
      condition = "cdp.status IN ('sent','completed')"
    } else {
      return res.status(400).json({ error: 'Parâmetro upcoming ou history obrigatório' })
    }

    const [rows]: any = await pool.query(
      `SELECT cdp.id, cdp.checklist_id, cdp.poll_date, cdp.status,
              cdp.completed_count, cdp.total_count, cdp.completion_pct,
              cdp.selected_options, cdp.updated_at AS sent_at,
              c.name AS checklist_name,
              GROUP_CONCAT(ci.text ORDER BY ci.sort_order SEPARATOR '|||') AS items_concat
       FROM checklist_daily_polls cdp
       JOIN checklists c ON c.id = cdp.checklist_id
       JOIN checklist_items ci ON ci.checklist_id = cdp.checklist_id
       WHERE cdp.user_id = ? AND ${condition}
       GROUP BY cdp.id
       ORDER BY cdp.poll_date DESC
       LIMIT 30`,
      upcoming === 'true' ? [req.userId, getTodaySaoPaulo()] : [req.userId]
    )

    const polls = rows.map((row: any) => {
      const rawOptions = row.selected_options
      return {
        id: row.id,
        checklist_id: row.checklist_id,
        checklist_name: row.checklist_name,
        poll_date: row.poll_date instanceof Date
          ? row.poll_date.toISOString().slice(0, 10)
          : String(row.poll_date).slice(0, 10),
        status: row.status,
        completed_count: row.completed_count,
        total_count: row.total_count,
        completion_pct: Number(row.completion_pct),
        selected_options: Array.isArray(rawOptions)
          ? rawOptions
          : (rawOptions ? JSON.parse(rawOptions) : []),
        items: row.items_concat ? row.items_concat.split('|||') : [],
        sent_at: row.sent_at,
      }
    })

    res.json(polls)
  } catch (err: any) {
    console.error('[checklists] GET /polls', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// -------- GET /api/checklists/stats - contadores de conclusão por checklist --------
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const hoje = getTodaySaoPaulo()
    const [rows]: any = await pool.query(
      `SELECT c.id AS checklist_id,
              c.recurrence_type, c.recurrence_days,
              DATE(c.created_at) AS created_date,
              SUM(CASE WHEN cdp.completion_pct = 100 AND cdp.poll_date >= ? THEN 1 ELSE 0 END) AS week_count,
              SUM(CASE WHEN cdp.completion_pct = 100 AND cdp.poll_date >= ? THEN 1 ELSE 0 END) AS month_count,
              SUM(CASE WHEN cdp.completion_pct = 100 THEN 1 ELSE 0 END) AS total_count
       FROM checklists c
       LEFT JOIN checklist_daily_polls cdp
         ON cdp.checklist_id = c.id AND cdp.status IN ('sent', 'completed')
       WHERE c.user_id = ?
       GROUP BY c.id`,
      [somarDias(hoje, -6), somarDias(hoje, -29), req.userId!],
    )

    // A recorrência de cada meta define quantos dias a janela realmente tinha.
    // Sem isso, um checklist de seg–sex aparecia como "5/7" e "22/30".
    const [itemRows]: any = await pool.query(
      `SELECT i.checklist_id, i.text, i.recurrence_type, i.recurrence_days
         FROM checklist_items i
         JOIN checklists c ON c.id = i.checklist_id
        WHERE c.user_id = ?`,
      [req.userId!],
    )
    const itensPorChecklist = new Map<string, any[]>()
    for (const item of itemRows) {
      const lista = itensPorChecklist.get(item.checklist_id) ?? []
      lista.push(item)
      itensPorChecklist.set(item.checklist_id, lista)
    }

    const stats = rows.map((r: any) => {
      const itens = itensPorChecklist.get(r.checklist_id) ?? []
      const criadoEm = dataISO(r.created_date)
      return {
        checklist_id: r.checklist_id,
        week_count: Number(r.week_count) || 0,
        month_count: Number(r.month_count) || 0,
        total_count: Number(r.total_count) || 0,
        week_expected: contarDiasComEnvioNaJanela(itens, r, hoje, 7, criadoEm),
        month_expected: contarDiasComEnvioNaJanela(itens, r, hoje, 30, criadoEm),
      }
    })

    res.json(stats)
  } catch (err: any) {
    console.error('[checklists] GET /stats', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// -------- GET /api/checklists/history - histórico de 12 semanas de cada checklist --------
// Uma consulta só para a análise desenhar um heatmap por item de cada checklist,
// sem chamar o /dashboard (que calcula ranking e constância) para cada um.
router.get('/history', async (req: Request, res: Response) => {
  try {
    const today = getTodaySaoPaulo()
    const [rows]: any = await pool.query(
      `SELECT cdp.checklist_id, cdp.poll_date, cdp.completion_pct, cdp.selected_options, cdp.poll_items
       FROM checklist_daily_polls cdp
       JOIN checklists c ON c.id = cdp.checklist_id
       WHERE c.user_id = ? AND cdp.poll_date >= DATE_SUB(?, INTERVAL 83 DAY)
       ORDER BY cdp.poll_date`,
      [req.userId!, today],
    )

    const porChecklist: Record<string, Array<{ poll_date: string; completion_pct: number; selected_options: string[]; items: string[] | null }>> = {}
    for (const r of rows) {
      const raw = r.selected_options
      const rawItems = r.poll_items
      ;(porChecklist[r.checklist_id] ??= []).push({
        poll_date: r.poll_date,
        completion_pct: Number(r.completion_pct),
        selected_options: Array.isArray(raw) ? raw : (raw ? JSON.parse(raw) : []),
        // NULL = enquete antiga (todas as metas). Array = metas realmente enviadas.
        items: rawItems == null ? null : (Array.isArray(rawItems) ? rawItems : JSON.parse(rawItems)),
      })
    }

    res.json(porChecklist)
  } catch (err: any) {
    console.error('[checklists] GET /history', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// -------- GET /api/checklists/dashboard - dados do dashboard do checklist --------
router.get('/dashboard', async (req: Request, res: Response) => {
  try {
    const { checklistId } = req.query

    let checklist
    if (checklistId) {
      checklist = await getChecklistById(String(checklistId), req.userId!)
      if (!checklist) return res.status(404).json({ error: 'Checklist não encontrado.' })
    } else {
      checklist = await getMostRecentChecklist(req.userId!)
    }
    if (!checklist) return res.json({ checklist: null, today: null, todayInfo: null, history: [], itemStats: [], constancia: constanciaZerada() })

    const today = getTodaySaoPaulo()

    const [todayRows]: any = await pool.query(
      `SELECT id, poll_date, waha_poll_id, selected_options, poll_items,
              completed_count, total_count, completion_pct, status, created_at
       FROM checklist_daily_polls
       WHERE checklist_id = ? AND poll_date = ?`,
      [checklist.id, today],
    )

    const rawOpts = todayRows[0]?.selected_options
    const selectedOptions = Array.isArray(rawOpts) ? rawOpts : (rawOpts ? JSON.parse(rawOpts) : [])
    const rawPollItems = todayRows[0]?.poll_items
    const pollItems = rawPollItems == null
      ? null
      : (Array.isArray(rawPollItems) ? rawPollItems : JSON.parse(rawPollItems))

    const items = await getItems(checklist.id)
    // Sem enquete ainda: a prévia é o que seria enviado hoje pela configuração.
    const itensAtivosHoje = itensAtivosNoDia(items, checklist, getDayOfWeekSaoPaulo())

    const todayPoll = todayRows.length > 0 ? {
      ...todayRows[0],
      selected_options: selectedOptions,
      // NULL = enquete antiga (todas as metas do checklist).
      items: pollItems ?? items.map((i: any) => i.text),
    } : null

    const quantidadeHoje = todayPoll?.items.length ?? itensAtivosHoje.length
    const todayInfo = {
      count: quantidadeHoje,
      canSend: quantidadeHoje >= MINIMO_ITENS_ENVIO,
      // 0 = nada hoje; 1 = mensagem de texto (enquete exige 2 opções); 2+ = enquete.
      reason: quantidadeHoje === 0 ? 'nenhum_item' : quantidadeHoje < MINIMO_ITENS_ENQUETE ? 'texto' : 'ok',
      items: todayPoll?.items ?? itensAtivosHoje.map((i: any) => i.text),
      // O que ainda vai sair hoje, por horário (metas podem ter horário próprio).
      later: checklist.is_active
        ? aindaHoje(items, checklist, todayPoll?.items ?? [], getDayOfWeekSaoPaulo(), Number(relogioSP(new Date()).hora.slice(0, 2)))
        : [],
    }

    const [historyRows]: any = await pool.query(
      `SELECT poll_date, completed_count, total_count, completion_pct, status
       FROM checklist_daily_polls
       WHERE checklist_id = ?
       ORDER BY poll_date DESC
       LIMIT 84`,
      [checklist.id],
    )

    const history = historyRows.map((r: any) => ({
      ...r,
      selected_options: undefined,
    }))

    const [itemPollRows]: any = await pool.query(
      `SELECT selected_options, poll_items
       FROM checklist_daily_polls
       WHERE checklist_id = ? AND status IN ('sent', 'completed')
         AND poll_date >= ?`,
      [checklist.id, somarDias(getTodaySaoPaulo(), -29)],
    )
    const pollsRecentes = itemPollRows.map((r: any) => {
      const raw = r.selected_options
      const rawItens = r.poll_items
      return {
        selected: Array.isArray(raw) ? raw : (raw ? JSON.parse(raw) : []),
        items: rawItens == null ? null : (Array.isArray(rawItens) ? rawItens : JSON.parse(rawItens)),
      }
    })
    const itemStats = computeItemStats(items.map((i: any) => i.text), pollsRecentes)

    const [streakPollRows]: any = await pool.query(
      `SELECT poll_date, completed_count, completion_pct, selected_options, poll_items
         FROM checklist_daily_polls
        WHERE checklist_id = ? AND status IN ('sent', 'completed')
        ORDER BY poll_date ASC`,
      [checklist.id],
    )
    const pollsChronological = streakPollRows.map((r: any) => {
      const raw = r.selected_options
      const rawItens = r.poll_items
      return {
        selected: Array.isArray(raw) ? raw : (raw ? JSON.parse(raw) : []),
        items: rawItens == null ? null : (Array.isArray(rawItens) ? rawItens : JSON.parse(rawItens)),
      }
    })
    const itemStreaks = computeItemStreaks(items.map((i: any) => i.text), pollsChronological)

    const pollsResumo: PollResumo[] = streakPollRows.map((r: any) => ({
      poll_date: r.poll_date instanceof Date
        ? r.poll_date.toISOString().slice(0, 10)
        : String(r.poll_date).slice(0, 10),
      completed_count: r.completed_count,
      completion_pct: r.completion_pct,
    }))
    const constancia = computeConsistency(pollsResumo, today)
    const streaksByText = new Map(itemStreaks.map((s) => [s.text, s]))
    const metaPorTexto = new Map<string, number>(items.filter((i: any) => i.weekly_goal).map((i: any) => [i.text, i.weekly_goal]))
    const marcasPorDia = streakPollRows.map((r: any) => ({ data: dataISO(r.poll_date)!, marcados: lerListaJson(r.selected_options) }))
    const itemStatsWithStreak = itemStats.map((stat) => {
      const streak = streaksByText.get(stat.text)
      const meta = metaPorTexto.get(stat.text)
      const semana = meta ? progressoSemanal(stat.text, meta, marcasPorDia, today) : null
      return {
        ...stat,
        weekly_goal: meta ?? null,
        week_done: semana?.feitos ?? 0,
        weeks_streak: semana?.semanasSeguidas ?? 0,
        streak_current: streak?.current ?? 0,
        streak_best: streak?.best ?? 0,
      }
    })

    res.json({ checklist: { ...checklist, items }, today: todayPoll, todayInfo, history, itemStats: itemStatsWithStreak, constancia })
  } catch (err: any) {
    console.error('[checklists] GET /dashboard', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// -------- POST /api/checklists/:id/today/mark - marca item pela Home --------
router.post('/:id/today/mark', async (req: Request, res: Response) => {
  try {
    const itemText = typeof req.body?.itemText === 'string' ? req.body.itemText.trim() : ''
    if (!itemText) return res.status(400).json({ error: 'itemText é obrigatório' })

    const today = getTodaySaoPaulo()
    const [pollRows]: any = await pool.query(
      `SELECT p.id, p.status, p.poll_items, c.send_time, c.recurrence_type, c.recurrence_days
         FROM checklist_daily_polls p JOIN checklists c ON c.id = p.checklist_id
        WHERE p.checklist_id = ? AND p.user_id = ? AND p.poll_date = ?`,
      [req.params.id, req.userId, today],
    )
    if (!pollRows.length) return res.status(404).json({ error: 'Checklist de hoje ainda não foi enviado.' })
    const poll = pollRows[0]
    if (!['sent', 'completed'].includes(poll.status)) {
      return res.status(409).json({ error: 'Checklist ainda não está disponível para marcação.' })
    }

    // Valem as metas enviadas hoje e as que ainda vão sair (dá para adiantar).
    // NULL = enquete antiga, quando todas as metas do checklist entravam.
    const itens = await getItems(req.params.id)
    const enviadas = poll.poll_items == null ? itens.map((i: any) => i.text) : lerListaJson(poll.poll_items)
    const depois = aindaHoje(itens, poll, enviadas, getDayOfWeekSaoPaulo()).flatMap((g) => g.itens)
    if (![...enviadas, ...depois].includes(itemText)) {
      return res.status(404).json({ error: 'Esta meta não faz parte do checklist de hoje.' })
    }

    return res.json(await marcarNoDia(poll.id, itemText))
  } catch (err: any) {
    console.error('[checklists] POST /:id/today/mark', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// -------- POST /api/checklists/:id/resume - retoma checklist pausado --------
// Body: { sendNow?: boolean }. Com sendNow, manda a enquete de hoje na hora:
// a pausa acontece no horário de envio, então quem retoma depois disso só
// receberia a próxima amanhã. Envio normal (sem force): se a enquete de hoje
// já saiu, não duplica. Falha no envio não desfaz a retomada.
router.post('/:id/resume', async (req: Request, res: Response) => {
  try {
    const existente = await getChecklistById(req.params.id, req.userId!)
    if (!existente) return res.status(404).json({ error: 'Checklist não encontrado.' })

    await retomarChecklist(req.params.id)

    let sent = false
    let sendError: string | null = null
    if (req.body?.sendNow) {
      try {
        await sendDailyPoll(req.params.id, req.userId!)
        const [polls]: any = await pool.query(
          'SELECT id FROM checklist_daily_polls WHERE checklist_id = ? AND poll_date = ?',
          [req.params.id, getTodaySaoPaulo()],
        )
        sent = polls.length > 0
      } catch (err: any) {
        console.error('[checklists] POST /:id/resume erro no envio:', err.message)
        sendError = err.message
      }
    }

    const checklist = await getChecklistById(req.params.id, req.userId!)
    checklist.items = await getItems(req.params.id)
    res.json({ checklist, sent, sendError })
  } catch (err: any) {
    console.error('[checklists] POST /:id/resume', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// -------- POST /api/checklists/send-now - envio manual/teste --------
router.post('/send-now', async (req: Request, res: Response) => {
  try {
    const { force, checklistId: requestedId } = req.body

    let checklist
    if (requestedId) {
      // Verificar ownership do checklist específico
      const [rows]: any = await pool.query(
        'SELECT id, user_id FROM checklists WHERE id = ? AND user_id = ?',
        [requestedId, req.userId!]
      )
      if (!rows.length) return res.status(404).json({ error: 'Checklist não encontrado.' })
      checklist = rows[0]
    } else {
      checklist = await getMostRecentChecklist(req.userId!)
      if (!checklist) return res.status(404).json({ error: 'Nenhum checklist cadastrado.' })
    }

    let resultado
    try {
      resultado = await sendDailyPoll(checklist.id, req.userId!, { force: !!force })
    } catch (err: any) {
      if (err instanceof EnqueteIndisponivelError) {
        return res.status(409).json({ error: err.message })
      }
      console.error('[checklists] POST /send-now erro no dispatch:', err.message)
      return res.status(502).json({ error: `Erro ao enviar pelo WhatsApp: ${mensagemErroWaha(err)}` })
    }

    res.json({ ok: true, sent: resultado.enviadas, reason: resultado.motivo })
  } catch (err: any) {
    console.error('[checklists] POST /send-now', err)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

export default router
