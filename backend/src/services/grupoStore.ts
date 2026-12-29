import crypto from 'crypto'
import type { PoolConnection } from 'mysql2/promise'
import pool from '../db'
import { ErroHttp } from './erroPublico'
import { primeiroNome } from './contaVisivel'
import { emTransacao } from './transacao'

/**
 * Grupo que divide contas (casal, família). Cada pessoa fica em um só. Ele
 * nasce no primeiro convite e acaba quando sobra uma pessoa: senão, um convite
 * futuro abriria para outra pessoa o que foi compartilhado com a anterior.
 */
export const MAX_PESSOAS = 10
export const DIAS_DO_CONVITE = 7

type Consulta = Pick<PoolConnection, 'query'>

const hash = (codigo: string): string => crypto.createHash('sha256').update(codigo).digest('hex')

export async function grupoDe(userId: string, conn: Consulta = pool): Promise<string | null> {
  const [[m]]: any = await conn.query('SELECT household_id FROM household_members WHERE user_id = ?', [userId])
  return m?.household_id ?? null
}

/** Quem está no grupo, de quem entrou primeiro ao último. O mais antigo pode tirar os outros. */
async function pessoasDo(grupo: string, conn: Consulta = pool): Promise<Array<{ id: string; nome: string }>> {
  const [pessoas]: any = await conn.query(
    `SELECT u.id, ${primeiroNome('u')} AS nome FROM household_members m JOIN users u ON u.id = m.user_id
      WHERE m.household_id = ? ORDER BY m.seq`, [grupo])
  return pessoas
}

/** Uma mudança por vez no grupo. Primeira consulta da transação: o que se lê depois já é o estado atual. */
const travar = (conn: Consulta, grupo: string) => conn.query('SELECT id FROM households WHERE id = ? FOR UPDATE', [grupo])

export interface Grupo {
  pessoas: Array<{ id: string; nome: string; eu: boolean }>
  /** Convite em aberto; o link só aparece na criação. */
  convite_ate: string | null
  posso_tirar: boolean
}

export async function verGrupo(userId: string): Promise<Grupo | null> {
  const grupo = await grupoDe(userId)
  if (!grupo) return null
  const [pessoas, [[g]]]: any = await Promise.all([
    pessoasDo(grupo),
    pool.query('SELECT invite_expires_at FROM households WHERE id = ?', [grupo]),
  ])
  const ate: Date | null = g?.invite_expires_at ?? null
  return {
    pessoas: pessoas.map((p: any) => ({ ...p, eu: p.id === userId })),
    convite_ate: ate && ate > new Date() ? ate.toISOString() : null,
    posso_tirar: pessoas[0]?.id === userId,
  }
}

/** Cria o convite (e o grupo, se for o primeiro). Um convite novo derruba o anterior. */
export async function convidar(userId: string): Promise<{ codigo: string; convite_ate: string }> {
  const codigo = crypto.randomBytes(12).toString('base64url')
  const ate = new Date(Date.now() + DIAS_DO_CONVITE * 24 * 60 * 60 * 1000)
  await emTransacao(async (conn) => {
    let grupo = await grupoDe(userId, conn)
    if (!grupo) {
      grupo = crypto.randomUUID()
      await conn.query('INSERT INTO households (id, created_at) VALUES (?, ?)', [grupo, new Date()])
      await conn.query('INSERT INTO household_members (user_id, household_id, joined_at) VALUES (?, ?, ?)', [userId, grupo, new Date()])
    }
    if ((await pessoasDo(grupo, conn)).length >= MAX_PESSOAS) throw new ErroHttp(409, `O grupo já tem ${MAX_PESSOAS} pessoas`)
    await conn.query('UPDATE households SET invite_hash = ?, invite_expires_at = ? WHERE id = ?', [hash(codigo), ate, grupo])
  })
  return { codigo, convite_ate: ate.toISOString() }
}

export async function cancelarConvite(userId: string): Promise<void> {
  const grupo = await grupoDe(userId)
  if (!grupo) return
  await emTransacao(async (conn) => {
    await travar(conn, grupo)
    await conn.query('UPDATE households SET invite_hash = NULL, invite_expires_at = NULL WHERE id = ?', [grupo])
    await encerrarSeSozinho(conn, grupo)
  })
}

const CONVITE_INVALIDO = 'Este convite venceu ou já foi usado. Peça outro a quem convidou você.'

/** Trava o grupo do convite, para dois aceites ao mesmo tempo não usarem o mesmo código. */
async function grupoDoConvite(codigo: string, conn: Consulta, comTrava = false): Promise<string> {
  const [[g]]: any = await conn.query(
    `SELECT id FROM households WHERE invite_hash = ? AND invite_expires_at > ?${comTrava ? ' FOR UPDATE' : ''}`,
    [hash(codigo), new Date()])
  if (!g) throw new ErroHttp(404, CONVITE_INVALIDO)
  return g.id
}

export async function lerConvite(codigo: string): Promise<{ pessoas: string[] }> {
  return { pessoas: (await pessoasDo(await grupoDoConvite(codigo, pool))).map((p) => p.nome) }
}

export async function entrar(userId: string, codigo: string): Promise<void> {
  const atual = await grupoDe(userId)
  await emTransacao(async (conn) => {
    const grupo = await grupoDoConvite(codigo, conn, true)
    if (atual === grupo) throw new ErroHttp(409, 'Você já está neste grupo')
    if (atual) {
      await travar(conn, atual)
      // Grupo só com a própria pessoa é um convite que ninguém aceitou: sai de cena.
      if ((await pessoasDo(atual, conn)).length > 1) {
        throw new ErroHttp(409, 'Você já divide contas com outra pessoa. Saia desse grupo em Configurações antes de entrar em outro.')
      }
      await conn.query('DELETE FROM households WHERE id = ?', [atual])
    }
    if ((await pessoasDo(grupo, conn)).length >= MAX_PESSOAS) throw new ErroHttp(409, `O grupo já tem ${MAX_PESSOAS} pessoas`)
    await conn.query('INSERT INTO household_members (user_id, household_id, joined_at) VALUES (?, ?, ?)', [userId, grupo, new Date()])
    await conn.query('UPDATE households SET invite_hash = NULL, invite_expires_at = NULL WHERE id = ?', [grupo])
  })
}

/** Sai do grupo (`alvo` é a própria pessoa) ou, sendo quem está há mais tempo, tira alguém. */
export async function tirarDoGrupo(userId: string, alvo: string): Promise<void> {
  const grupo = await grupoDe(userId)
  if (!grupo) throw new ErroHttp(404, 'Você não está em um grupo')
  await emTransacao(async (conn) => {
    await travar(conn, grupo)
    const pessoas = await pessoasDo(grupo, conn)
    if (!pessoas.some((p) => p.id === alvo)) throw new ErroHttp(404, 'Esta pessoa não está no seu grupo')
    if (alvo !== userId && pessoas[0].id !== userId) throw new ErroHttp(403, `Só ${pessoas[0].nome} pode tirar alguém do grupo`)
    await sairNaTransacao(conn, alvo)
  })
}

/** Tira a pessoa do grupo: as contas dela voltam a ser só dela, e as dos outros somem para ela. */
export async function sairNaTransacao(conn: Consulta, userId: string): Promise<void> {
  const grupo = await grupoDe(userId, conn)
  if (!grupo) return
  await travar(conn, grupo)
  await conn.query('UPDATE bills SET household_id = NULL WHERE user_id = ? AND household_id = ?', [userId, grupo])
  await conn.query('DELETE FROM household_members WHERE user_id = ?', [userId])
  await encerrarSeSozinho(conn, grupo)
  // Lembretes já agendados de contas que deixaram de ser vistas.
  await conn.query(
    `DELETE n FROM notifications n
       JOIN bill_occurrences o ON o.id = n.bill_occurrence_id
       JOIN bills b ON b.id = o.bill_id
      WHERE n.status = 'scheduled' AND ((n.user_id = ? AND b.user_id <> ?) OR (b.user_id = ? AND n.user_id <> ?))`,
    [userId, userId, userId, userId])
}

/** ON DELETE SET NULL em bills.household_id: as contas de quem sobrou deixam de ser compartilhadas. */
async function encerrarSeSozinho(conn: Consulta, grupo: string): Promise<void> {
  if ((await pessoasDo(grupo, conn)).length <= 1) await conn.query('DELETE FROM households WHERE id = ?', [grupo])
}

/** A conta deixou de ser compartilhada: os lembretes agendados para os outros saem. */
export async function esquecerLembretesDosOutros(billId: string): Promise<void> {
  await pool.query(
    `DELETE n FROM notifications n
       JOIN bill_occurrences o ON o.id = n.bill_occurrence_id
       JOIN bills b ON b.id = o.bill_id
      WHERE b.id = ? AND n.status = 'scheduled' AND n.user_id <> b.user_id`, [billId])
}
