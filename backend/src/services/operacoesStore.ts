import type { Pool, PoolConnection } from 'mysql2/promise'
import pool from '../db'
import { AssetKind, formatDateSaoPaulo } from './assetMath'
import { centavos, ddmm } from './datas'
import { ErroHttp } from './erroPublico'
import { Apuracao, Operacao, TipoOperacao, apurar, resultadoPorOperacao } from './operacoes'
import type { TipoProvento } from './relatorioIr'

/**
 * Banco das operações e dos proventos. `assets.quantity` e `assets.avg_price`
 * são o resultado da razão e continuam sendo o que o resto do app lê: toda
 * escrita aqui refaz a conta e atualiza os dois na mesma transação.
 */

export interface AtivoBasico {
  id: string
  ticker: string
  kind: AssetKind
}

const COLUNAS = `o.id, o.seq, o.asset_id, o.ticker, o.asset_kind, o.kind,
  DATE_FORMAT(o.traded_on, '%Y-%m-%d') AS traded_on, o.quantity, o.price, o.costs`

const paraOperacao = (r: any): Operacao => ({
  id: r.id,
  ordem: Number(r.seq),
  tipo: r.kind,
  data: r.traded_on,
  quantidade: Number(r.quantity),
  preco: Number(r.price),
  custos: Number(r.costs),
})

const comDayTrade = (kind: AssetKind): boolean => kind === 'stock'

async function naTransacao<T>(acao: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const saida = await acao(conn)
    await conn.commit()
    return saida
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

async function travarAtivo(conn: PoolConnection, userId: string, id: string): Promise<AtivoBasico> {
  const [[ativo]]: any = await conn.query('SELECT id, ticker, kind FROM assets WHERE id = ? AND user_id = ? FOR UPDATE', [id, userId])
  if (!ativo) throw new ErroHttp(404, 'Ativo não encontrado')
  return ativo
}

async function operacoesDe(conn: Pool | PoolConnection, ativoId: string): Promise<Operacao[]> {
  const [rows]: any = await conn.query(`SELECT ${COLUNAS} FROM asset_operations o WHERE o.asset_id = ?`, [ativoId])
  return rows.map(paraOperacao)
}

const quantidadeBr = (n: number): string => n.toLocaleString('pt-BR', { maximumFractionDigits: 8 })

/** Refaz a conta do ativo; recusa se alguma venda ficar sem saldo. */
async function recalcular(conn: PoolConnection, ativo: AtivoBasico): Promise<Apuracao> {
  const apuracao = apurar(await operacoesDe(conn, ativo.id), { dayTrade: comDayTrade(ativo.kind) })
  if (apuracao.semSaldo) {
    const { data, disponivel } = apuracao.semSaldo
    throw new ErroHttp(422, `Em ${ddmm(data)}/${data.slice(0, 4)} você teria só ${quantidadeBr(disponivel)} ${ativo.ticker} para vender. Confira a data, a quantidade e as compras anteriores`)
  }
  await conn.query('UPDATE assets SET quantity = ?, avg_price = ? WHERE id = ?', [
    apuracao.posicao.quantidade, apuracao.posicao.precoMedio.toFixed(8), ativo.id,
  ])
  return apuracao
}

export interface DadosOperacao {
  tipo: TipoOperacao
  data: string
  quantidade: number
  preco: number
  custos: number
}

async function inserir(conn: PoolConnection, userId: string, ativo: AtivoBasico, d: DadosOperacao): Promise<void> {
  await conn.query(
    `INSERT INTO asset_operations (user_id, asset_id, ticker, asset_kind, kind, traded_on, quantity, price, costs)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, ativo.id, ativo.ticker, ativo.kind, d.tipo, d.data, d.quantidade, d.preco, d.custos],
  )
}

export function criarOperacao(userId: string, ativoId: string, dados: DadosOperacao): Promise<void> {
  return naTransacao(async (conn) => {
    const ativo = await travarAtivo(conn, userId, ativoId)
    await inserir(conn, userId, ativo, dados)
    await recalcular(conn, ativo)
  })
}

async function ativoDaOperacao(conn: PoolConnection, userId: string, id: string): Promise<{ ativo: AtivoBasico; tipo: TipoOperacao }> {
  const [[op]]: any = await conn.query('SELECT asset_id, kind FROM asset_operations WHERE id = ? AND user_id = ?', [id, userId])
  if (!op?.asset_id) throw new ErroHttp(404, 'Operação não encontrada')
  return { ativo: await travarAtivo(conn, userId, op.asset_id), tipo: op.kind }
}

/** O tipo não muda na edição: posição informada e compra são coisas diferentes na conta. */
export function editarOperacao(userId: string, id: string, d: DadosOperacao): Promise<void> {
  return naTransacao(async (conn) => {
    const { ativo, tipo } = await ativoDaOperacao(conn, userId, id)
    if ((tipo === 'posicao') !== (d.tipo === 'posicao')) throw new ErroHttp(400, 'O tipo dessa operação não pode mudar')
    await conn.query(
      'UPDATE asset_operations SET kind = ?, traded_on = ?, quantity = ?, price = ?, costs = ? WHERE id = ?',
      [d.tipo, d.data, d.quantidade, d.preco, d.custos, id],
    )
    await recalcular(conn, ativo)
  })
}

export function apagarOperacao(userId: string, id: string): Promise<void> {
  return naTransacao(async (conn) => {
    const { ativo } = await ativoDaOperacao(conn, userId, id)
    await conn.query('DELETE FROM asset_operations WHERE id = ?', [id])
    await recalcular(conn, ativo)
  })
}

/**
 * Posição digitada no cadastro ou na edição do ativo. Se a última anotação já é
 * uma posição, ela é corrigida no lugar; depois de compras e vendas, entra uma
 * posição nova na data informada, e o histórico anterior fica como foi.
 */
export function definirPosicao(userId: string, ativoId: string, quantidade: number, precoMedio: number, data?: string): Promise<void> {
  return naTransacao(async (conn) => {
    const ativo = await travarAtivo(conn, userId, ativoId)
    const operacoes = (await operacoesDe(conn, ativoId)).sort((a, b) => a.data.localeCompare(b.data) || a.ordem - b.ordem)
    const ultima = operacoes[operacoes.length - 1]
    if (ultima?.tipo === 'posicao') {
      await conn.query('UPDATE asset_operations SET quantity = ?, price = ? WHERE id = ?', [quantidade, precoMedio, ultima.id])
    } else if (quantidade > 0 || ultima) {
      await inserir(conn, userId, ativo, {
        tipo: 'posicao', data: data ?? formatDateSaoPaulo(new Date()), quantidade, preco: precoMedio, custos: 0,
      })
    }
    await recalcular(conn, ativo)
  })
}

/** Trocar o ticker corrige o cadastro inteiro, inclusive as cópias no histórico. */
export async function renomearNoHistorico(ativoId: string, ticker: string, kind: AssetKind): Promise<void> {
  for (const tabela of ['asset_operations', 'asset_dividends']) {
    await pool.query(`UPDATE ${tabela} SET ticker = ?, asset_kind = ? WHERE asset_id = ?`, [ticker, kind, ativoId])
  }
}

/**
 * Remove o ativo da carteira. Vendas e proventos entram na declaração, então o
 * histórico fica (com a posição zerada hoje), a menos que se peça para apagar.
 */
export function removerAtivo(userId: string, ativoId: string, apagarHistorico: boolean): Promise<void> {
  return naTransacao(async (conn) => {
    const ativo = await travarAtivo(conn, userId, ativoId)
    const [[tem]]: any = await conn.query(
      `SELECT EXISTS (SELECT 1 FROM asset_operations WHERE asset_id = ? AND kind = 'venda')
           OR EXISTS (SELECT 1 FROM asset_dividends WHERE asset_id = ?) AS historico`,
      [ativoId, ativoId],
    )
    if (apagarHistorico || !tem.historico) {
      await conn.query('DELETE FROM asset_operations WHERE asset_id = ?', [ativoId])
      await conn.query('DELETE FROM asset_dividends WHERE asset_id = ?', [ativoId])
    } else {
      await inserir(conn, userId, ativo, { tipo: 'posicao', data: formatDateSaoPaulo(new Date()), quantidade: 0, preco: 0, custos: 0 })
    }
    await conn.query('DELETE FROM assets WHERE id = ?', [ativoId])
  })
}

export async function listarOperacoes(userId: string, ativoId: string) {
  const [[ativo]]: any = await pool.query('SELECT id, ticker, kind FROM assets WHERE id = ? AND user_id = ?', [ativoId, userId])
  if (!ativo) throw new ErroHttp(404, 'Ativo não encontrado')
  const operacoes = await operacoesDe(pool, ativoId)
  const { posicao, vendas } = apurar(operacoes, { dayTrade: comDayTrade(ativo.kind) })
  const resultados = resultadoPorOperacao(vendas)
  return {
    posicao: { quantidade: posicao.quantidade, preco_medio: posicao.precoMedio },
    operacoes: operacoes
      .sort((a, b) => b.data.localeCompare(a.data) || b.ordem - a.ordem)
      .map(({ ordem: _ordem, ...o }) => ({
        ...o,
        resultado: resultados.get(o.id)?.resultado ?? null,
        day_trade: resultados.get(o.id)?.dayTrade ?? false,
      })),
  }
}

export interface Razao {
  ativoId: string | null
  ticker: string
  kind: AssetKind
  operacoes: Operacao[]
}

/** Razões do usuário, uma por ativo. As de ativo removido ficam agrupadas pelo ticker. */
export async function razoes(userId: string): Promise<Razao[]> {
  const [rows]: any = await pool.query(`SELECT ${COLUNAS} FROM asset_operations o WHERE o.user_id = ?`, [userId])
  const porAtivo = new Map<string, Razao>()
  for (const r of rows) {
    const chave = r.asset_id ?? `removido:${r.ticker}`
    const razao: Razao = porAtivo.get(chave) ?? { ativoId: r.asset_id, ticker: r.ticker, kind: r.asset_kind, operacoes: [] }
    razao.operacoes.push(paraOperacao(r))
    porAtivo.set(chave, razao)
  }
  return [...porAtivo.values()]
}

export interface ResumoAtivo {
  /** Total recebido em proventos. */
  proventos: number
  /** Lucro ou prejuízo das vendas. */
  realizado: number
  /** Tudo o que já foi colocado no ativo. */
  aplicado: number
}

export async function resumoDosAtivos(userId: string): Promise<Map<string, ResumoAtivo>> {
  const [lista, [proventos]]: [Razao[], any] = await Promise.all([
    razoes(userId),
    pool.query('SELECT asset_id, SUM(amount) AS total FROM asset_dividends WHERE user_id = ? AND asset_id IS NOT NULL GROUP BY asset_id', [userId]),
  ])
  const recebido = new Map<string, number>(proventos.map((p: any) => [p.asset_id, Number(p.total)]))
  const resumo = new Map<string, ResumoAtivo>()
  for (const r of lista) {
    if (!r.ativoId) continue
    const { vendas, aplicado } = apurar(r.operacoes, { dayTrade: comDayTrade(r.kind) })
    resumo.set(r.ativoId, {
      proventos: recebido.get(r.ativoId) ?? 0,
      realizado: centavos(vendas.reduce((s, v) => s + v.resultado, 0)),
      aplicado,
    })
  }
  for (const [id, total] of recebido) if (!resumo.has(id)) resumo.set(id, { proventos: total, realizado: 0, aplicado: 0 })
  return resumo
}

// ─── Proventos ─────────────────────────────────────────────────────────────

export interface DadosProvento {
  ativo: string
  tipo: TipoProvento
  data: string
  valor: number
}

async function ativoDoUsuario(userId: string, id: string): Promise<AtivoBasico> {
  const [[ativo]]: any = await pool.query('SELECT id, ticker, kind FROM assets WHERE id = ? AND user_id = ?', [id, userId])
  if (!ativo) throw new ErroHttp(404, 'Ativo não encontrado')
  return ativo
}

export async function criarProvento(userId: string, d: DadosProvento): Promise<void> {
  const ativo = await ativoDoUsuario(userId, d.ativo)
  await pool.query(
    'INSERT INTO asset_dividends (user_id, asset_id, ticker, asset_kind, kind, paid_on, amount) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [userId, ativo.id, ativo.ticker, ativo.kind, d.tipo, d.data, d.valor],
  )
}

/** Sem `ativo` (provento de ativo já removido), só tipo, data e valor mudam. */
export async function editarProvento(userId: string, id: string, d: Omit<DadosProvento, 'ativo'> & { ativo?: string }): Promise<void> {
  const ativo = d.ativo ? await ativoDoUsuario(userId, d.ativo) : null
  const [r]: any = await pool.query(
    `UPDATE asset_dividends
        SET asset_id = COALESCE(?, asset_id), ticker = COALESCE(?, ticker), asset_kind = COALESCE(?, asset_kind),
            kind = ?, paid_on = ?, amount = ?
      WHERE id = ? AND user_id = ?`,
    [ativo?.id ?? null, ativo?.ticker ?? null, ativo?.kind ?? null, d.tipo, d.data, d.valor, id, userId],
  )
  if (!r.affectedRows) throw new ErroHttp(404, 'Provento não encontrado')
}

export async function apagarProvento(userId: string, id: string): Promise<void> {
  const [r]: any = await pool.query('DELETE FROM asset_dividends WHERE id = ? AND user_id = ?', [id, userId])
  if (!r.affectedRows) throw new ErroHttp(404, 'Provento não encontrado')
}

export async function listarProventos(userId: string, ano: number) {
  const [[itens], [anos], [[ultimos]]]: any = await Promise.all([
    pool.query(
      `SELECT id, asset_id, ticker, asset_kind, kind, DATE_FORMAT(paid_on, '%Y-%m-%d') AS paid_on, amount
         FROM asset_dividends WHERE user_id = ? AND paid_on BETWEEN ? AND ?
        ORDER BY paid_on DESC, created_at DESC`,
      [userId, `${ano}-01-01`, `${ano}-12-31`],
    ),
    pool.query('SELECT DISTINCT YEAR(paid_on) AS ano FROM asset_dividends WHERE user_id = ? ORDER BY ano DESC', [userId]),
    pool.query(
      'SELECT COALESCE(SUM(amount), 0) AS total FROM asset_dividends WHERE user_id = ? AND paid_on > ? - INTERVAL 1 YEAR AND paid_on <= ?',
      [userId, formatDateSaoPaulo(new Date()), formatDateSaoPaulo(new Date())],
    ),
  ])
  const lista = itens.map((i: any) => ({
    id: i.id, ativo: i.asset_id, ticker: i.ticker, ativo_tipo: i.asset_kind, tipo: i.kind, data: i.paid_on, valor: Number(i.amount),
  }))
  const porMes = Array.from({ length: 12 }, (_, m) => {
    const mes = `${ano}-${String(m + 1).padStart(2, '0')}`
    return { mes, total: centavos(lista.filter((i: any) => i.data.startsWith(mes)).reduce((s: number, i: any) => s + i.valor, 0)) }
  })
  return {
    ano,
    anos: anos.map((a: any) => Number(a.ano)),
    total: centavos(porMes.reduce((s, m) => s + m.total, 0)),
    ultimos_12_meses: Number(ultimos.total),
    por_mes: porMes,
    itens: lista,
  }
}
