import type { PoolConnection } from 'mysql2/promise'
import pool from '../db'
import { aindaHoje, getDayOfWeekSaoPaulo, type GrupoDoDia } from './checklistRecurrence'
import { relogioSP } from './datas'
import { emTransacao } from './transacao'
import { lerListaJson, unirMarcados } from './whatsappCommands'

/**
 * O dia de um checklist: uma linha em checklist_daily_polls, que é a base de
 * toda estatística, e uma em checklist_poll_slots por mensagem enviada. Tudo o
 * que muda metas ou marcas do dia passa por aqui, para os totais saírem de uma
 * conta só.
 */

export interface SituacaoDoDia {
  /** Metas que contam hoje, incluindo a adiantada. */
  items: string[]
  selected_options: string[]
  completed_count: number
  total_count: number
  completion_pct: number
  status: 'sent' | 'completed'
}

interface DiaAberto {
  /** Metas que contam no dia (enviadas ou já marcadas). */
  itens: string[]
  /** Marcadas nas enquetes. */
  votos: string[]
  /** Marcadas por /marcar ou pelo app: o voto não as apaga. */
  viaComando: string[]
}

/** Trava a linha do dia, aplica a mudança e grava os totais que decorrem dela. */
async function alterarDia(conn: PoolConnection, pollId: string, mudar: (dia: DiaAberto) => void): Promise<SituacaoDoDia> {
  const [[linha]]: any = await conn.query(
    'SELECT checklist_id, poll_items, selected_options, command_marked FROM checklist_daily_polls WHERE id = ? FOR UPDATE',
    [pollId],
  )
  if (!linha) throw new Error(`Registro do dia ${pollId} não existe`)

  let itens = lerListaJson(linha.poll_items)
  if (linha.poll_items == null) {
    // Enquete de antes de poll_items: todas as metas do checklist entravam.
    const [todos]: any = await conn.query('SELECT text FROM checklist_items WHERE checklist_id = ? ORDER BY sort_order', [linha.checklist_id])
    itens = todos.map((i: any) => i.text)
  }
  const dia: DiaAberto = { itens, votos: lerListaJson(linha.selected_options), viaComando: lerListaJson(linha.command_marked) }
  mudar(dia)

  const marcados = unirMarcados([...new Set(dia.votos)], dia.viaComando, dia.itens)
  const total = dia.itens.length || 1
  const situacao: SituacaoDoDia = {
    items: dia.itens,
    selected_options: marcados,
    completed_count: marcados.length,
    total_count: total,
    completion_pct: Math.min(Math.round((marcados.length / total) * 10000) / 100, 100),
    status: marcados.length >= total ? 'completed' : 'sent',
  }
  await conn.query(
    `UPDATE checklist_daily_polls
        SET poll_items = ?, selected_options = ?, command_marked = ?, completed_count = ?, total_count = ?, completion_pct = ?, status = ?
      WHERE id = ?`,
    [
      JSON.stringify(dia.itens), JSON.stringify(marcados), JSON.stringify([...new Set(dia.viaComando)]),
      situacao.completed_count, total, situacao.completion_pct, situacao.status, pollId,
    ],
  )
  return situacao
}

/** Guarda a mensagem que saiu e soma as metas dela ao dia. */
export async function registrarEnvio(checklistId: string, userId: string, data: string, itens: string[], wahaPollId: string | null): Promise<void> {
  await emTransacao(async (conn) => {
    await conn.query(
      `INSERT INTO checklist_daily_polls (checklist_id, user_id, poll_date, waha_poll_id, total_count, poll_items, status)
       VALUES (?, ?, ?, ?, 0, '[]', 'sent') ON DUPLICATE KEY UPDATE id = id`,
      [checklistId, userId, data, wahaPollId],
    )
    const [[{ id }]]: any = await conn.query('SELECT id FROM checklist_daily_polls WHERE checklist_id = ? AND poll_date = ? FOR UPDATE', [checklistId, data])
    await conn.query('INSERT INTO checklist_poll_slots (poll_id, waha_poll_id, items) VALUES (?, ?, ?)', [id, wahaPollId, JSON.stringify(itens)])
    await alterarDia(conn, id, (dia) => { dia.itens = [...new Set([...dia.itens, ...itens])] })
  })
}

/**
 * Marca uma meta. Vale também para a que ainda vai sair hoje: ela entra no dia
 * já feita e a enquete do horário dela sai sem ela.
 */
export const marcarNoDia = (pollId: string, item: string): Promise<SituacaoDoDia> =>
  emTransacao((conn) => alterarDia(conn, pollId, (dia) => {
    if (!dia.itens.includes(item)) dia.itens.push(item)
    dia.viaComando.push(item)
  }))

export const desmarcarNoDia = (pollId: string, item: string): Promise<SituacaoDoDia> =>
  emTransacao((conn) => alterarDia(conn, pollId, (dia) => {
    dia.votos = dia.votos.filter((i) => i !== item)
    dia.viaComando = dia.viaComando.filter((i) => i !== item)
  }))

export type ResultadoDoVoto = SituacaoDoDia | 'nao_encontrada' | 'antigo'

/**
 * Voto em uma enquete. O WhatsApp manda a seleção inteira daquela enquete, então
 * ela substitui o voto anterior dela e se soma ao das outras do dia.
 */
export async function registrarVoto(wahaPollId: string, selecionados: string[], timestamp: number): Promise<ResultadoDoVoto> {
  // Sufixo: o id gravado pode ter o chat na frente (LID ou c.us). A busca fica
  // fora da transação porque varre a tabela, e travar a varredura seguraria os outros votos.
  const sufixo = `%${wahaPollId.replace(/[\\%_]/g, '\\$&')}`
  const [[achado]]: any = await pool.query('SELECT poll_id AS id FROM checklist_poll_slots WHERE waha_poll_id LIKE ? LIMIT 1', [sufixo])
  // Enquete enviada antes de checklist_poll_slots existir: era a única do dia.
  const [[antigo]]: any = achado ? [[null]] : await pool.query('SELECT id FROM checklist_daily_polls WHERE waha_poll_id LIKE ? LIMIT 1', [sufixo])
  const pollId: string | undefined = achado?.id ?? antigo?.id
  if (!pollId) return 'nao_encontrada'

  return emTransacao(async (conn) => {
    const [[dia]]: any = await conn.query(
      'SELECT waha_poll_id, poll_items, last_vote_timestamp FROM checklist_daily_polls WHERE id = ? FOR UPDATE', [pollId])
    if (antigo) {
      await conn.query(
        `INSERT INTO checklist_poll_slots (poll_id, waha_poll_id, items, last_vote_timestamp)
         SELECT ?, ?, ?, ? FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM checklist_poll_slots WHERE poll_id = ?)`,
        [pollId, dia.waha_poll_id, JSON.stringify(lerListaJson(dia.poll_items)), dia.last_vote_timestamp, pollId],
      )
    }
    const [slots]: any = await conn.query('SELECT id, waha_poll_id, selected_options, last_vote_timestamp FROM checklist_poll_slots WHERE poll_id = ?', [pollId])
    const slot = slots.find((s: any) => s.waha_poll_id?.endsWith(wahaPollId))
    if (!slot) return 'nao_encontrada'
    // Votos podem chegar fora de ordem; vale o mais recente.
    if (slot.last_vote_timestamp && timestamp <= Number(slot.last_vote_timestamp)) return 'antigo'

    await conn.query('UPDATE checklist_poll_slots SET selected_options = ?, last_vote_timestamp = ? WHERE id = ?', [JSON.stringify(selecionados), timestamp, slot.id])
    await conn.query('UPDATE checklist_daily_polls SET last_vote_timestamp = ? WHERE id = ?', [timestamp, pollId])
    return alterarDia(conn, pollId, (d) => {
      d.votos = slots.flatMap((s: any) => (s === slot ? selecionados : lerListaJson(s.selected_options)))
    })
  })
}

export interface DiaDoChecklist {
  pollId: string
  nome: string
  /** Metas que já saíram (ou foram adiantadas). */
  itens: string[]
  marcados: string[]
  /** O que ainda vai sair hoje. */
  depois: GrupoDoDia[]
  /** Metas de hoje que não saíram, inclusive as de horário que já passou: dá para marcar. */
  naoEnviadas: string[]
}

/** Os checklists que já tiveram envio hoje, com o que ainda vai sair. */
export async function diaDosChecklists(userId: string, hoje: string): Promise<DiaDoChecklist[]> {
  const [polls]: any = await pool.query(
    `SELECT p.id, p.checklist_id, c.name, c.send_time, c.is_active, c.recurrence_type, c.recurrence_days, p.selected_options, p.poll_items
       FROM checklist_daily_polls p JOIN checklists c ON c.id = p.checklist_id
      WHERE p.user_id = ? AND p.poll_date = ?
      ORDER BY c.name`,
    [userId, hoje],
  )
  if (polls.length === 0) return []
  const [itens]: any = await pool.query(
    'SELECT checklist_id, text, recurrence_type, recurrence_days, send_hour FROM checklist_items WHERE checklist_id IN (?) ORDER BY sort_order',
    [polls.map((p: any) => p.checklist_id)],
  )
  const diaSemana = getDayOfWeekSaoPaulo()
  const horaAtual = Number(relogioSP(new Date()).hora.slice(0, 2))
  return polls.map((p: any) => {
    const doChecklist = itens.filter((i: any) => i.checklist_id === p.checklist_id)
    // NULL = enquete antiga (todas as metas do checklist).
    const enviados = p.poll_items == null ? doChecklist.map((i: any) => i.text) : lerListaJson(p.poll_items)
    return {
      pollId: p.id,
      nome: p.name || 'Checklist',
      itens: enviados,
      marcados: lerListaJson(p.selected_options),
      depois: p.is_active ? aindaHoje(doChecklist, p, enviados, diaSemana, horaAtual) : [],
      naoEnviadas: aindaHoje(doChecklist, p, enviados, diaSemana).flatMap((g) => g.itens),
    }
  })
}
