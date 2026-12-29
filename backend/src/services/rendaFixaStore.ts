import pool from '../db'
import { formatDateSaoPaulo } from './assetMath'
import { centavos, ddmm } from './datas'
import { ErroHttp } from './erroPublico'
import { obterSerie } from './indices'
import { Indexador, Resgate, Series, Titulo, calcularResgate, diasCorridos, valorBruto } from './rendaFixa'

/** Banco da renda fixa. O valor de hoje é sempre calculado na leitura, pela curva. */

export interface TituloGravado extends Titulo {
  id: string
  nome: string
  tipo: string
  encerradoEm: string | null
  valorEncerrado: number | null
}

export interface DadosTitulo {
  nome: string
  tipo: string
  indexador: Indexador
  taxa: number
  valor: number
  inicio: string
  vencimento: string | null
  isento: boolean
}

export async function titulosDoUsuario(userId: string): Promise<TituloGravado[]> {
  const [rows]: any = await pool.query(
    `SELECT id, name, kind, indexer, rate, principal, tax_exempt, closed_amount,
            DATE_FORMAT(started_on, '%Y-%m-%d') AS inicio, DATE_FORMAT(matures_on, '%Y-%m-%d') AS vencimento,
            DATE_FORMAT(closed_on, '%Y-%m-%d') AS encerrado
       FROM fixed_incomes WHERE user_id = ?
      ORDER BY closed_on IS NOT NULL, closed_on DESC, matures_on IS NULL, matures_on, started_on`,
    [userId],
  )
  return rows.map((r: any) => ({
    id: r.id,
    nome: r.name,
    tipo: r.kind,
    indexador: r.indexer,
    taxa: Number(r.rate),
    principal: Number(r.principal),
    inicio: r.inicio,
    vencimento: r.vencimento,
    isento: !!r.tax_exempt,
    encerradoEm: r.encerrado,
    valorEncerrado: r.closed_amount === null ? null : Number(r.closed_amount),
  }))
}

/** Busca só as séries que estes títulos usam. O CDI também é o calendário de dias úteis. */
export async function seriesPara(titulos: Titulo[]): Promise<Series> {
  if (titulos.length === 0) return { cdi: null, selic: null, ipca: null }
  const desde = titulos.reduce((menor, t) => (t.inicio < menor ? t.inicio : menor), titulos[0].inicio)
  const usa = (i: Indexador) => titulos.some((t) => t.indexador === i)
  const [cdi, selic, ipca] = await Promise.all([
    obterSerie('cdi', desde),
    usa('selic') ? obterSerie('selic', desde) : null,
    usa('ipca') ? obterSerie('ipca', desde) : null,
  ])
  return { cdi, selic, ipca }
}

const abertoEm = (t: TituloGravado, data: string): boolean => t.inicio <= data && (!t.encerradoEm || t.encerradoEm > data)

/** Quanto a renda fixa valia (bruto) e quanto estava aplicado num dia. Sem índice, vale o aplicado. */
export function rendaFixaEm(titulos: TituloGravado[], series: Series, data: string): { valor: number; aplicado: number } {
  const abertos = titulos.filter((t) => abertoEm(t, data))
  return {
    valor: centavos(abertos.reduce((s, t) => s + (valorBruto(t, data, series) ?? t.principal), 0)),
    aplicado: centavos(abertos.reduce((s, t) => s + t.principal, 0)),
  }
}

export async function rendaFixaHoje(userId: string): Promise<{ valor: number; aplicado: number }> {
  const titulos = (await titulosDoUsuario(userId)).filter((t) => !t.encerradoEm)
  if (titulos.length === 0) return { valor: 0, aplicado: 0 }
  return rendaFixaEm(titulos, await seriesPara(titulos), formatDateSaoPaulo(new Date()))
}

function resumir(t: TituloGravado, series: Series, hoje: string) {
  const data = t.encerradoEm ?? hoje
  const bruto = t.encerradoEm ? t.valorEncerrado : valorBruto(t, data, series)
  // Vencido e não resgatado: o imposto é o do vencimento.
  const fim = t.vencimento && t.vencimento < data ? t.vencimento : data
  const conta: Resgate | null = bruto === null ? null : calcularResgate(t.principal, bruto, t.inicio, fim, t.isento)
  return {
    id: t.id, nome: t.nome, tipo: t.tipo, indexador: t.indexador, taxa: t.taxa, valor: t.principal,
    inicio: t.inicio, vencimento: t.vencimento, isento: t.isento, encerrado_em: t.encerradoEm,
    dias: diasCorridos(t.inicio, fim),
    vencido: !t.encerradoEm && !!t.vencimento && t.vencimento <= hoje,
    hoje: conta,
  }
}

export async function listarRendaFixa(userId: string) {
  const hoje = formatDateSaoPaulo(new Date())
  const titulos = await titulosDoUsuario(userId)
  const series = await seriesPara(titulos.filter((t) => !t.encerradoEm))
  const lista = titulos.map((t) => resumir(t, series, hoje))
  const abertos = lista.filter((t) => !t.encerrado_em)
  const somar = (campo: (t: (typeof abertos)[number]) => number) => centavos(abertos.reduce((s, t) => s + campo(t), 0))
  return {
    titulos: lista,
    total: {
      aplicado: somar((t) => t.valor),
      bruto: somar((t) => t.hoje?.bruto ?? t.valor),
      liquido: somar((t) => t.hoje?.liquido ?? t.valor),
    },
    /** Títulos sem valor calculado: o Banco Central não respondeu e não há taxas guardadas. */
    sem_indice: abertos.filter((t) => !t.hoje).length,
  }
}

const valores = (d: DadosTitulo) => [d.nome, d.tipo, d.indexador, d.taxa, d.valor, d.inicio, d.vencimento, d.isento]

export async function criarTitulo(userId: string, d: DadosTitulo): Promise<void> {
  await pool.query(
    `INSERT INTO fixed_incomes (user_id, name, kind, indexer, rate, principal, started_on, matures_on, tax_exempt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, ...valores(d)],
  )
}

async function tituloDoUsuario(userId: string, id: string): Promise<TituloGravado> {
  const achado = (await titulosDoUsuario(userId)).find((t) => t.id === id)
  if (!achado) throw new ErroHttp(404, 'Título não encontrado')
  return achado
}

export async function editarTitulo(userId: string, id: string, d: DadosTitulo): Promise<void> {
  await tituloDoUsuario(userId, id)
  await pool.query(
    `UPDATE fixed_incomes SET name = ?, kind = ?, indexer = ?, rate = ?, principal = ?, started_on = ?, matures_on = ?, tax_exempt = ?
      WHERE id = ? AND user_id = ?`,
    [...valores(d), id, userId],
  )
}

export async function apagarTitulo(userId: string, id: string): Promise<void> {
  const [r]: any = await pool.query('DELETE FROM fixed_incomes WHERE id = ? AND user_id = ?', [id, userId])
  if (!r.affectedRows) throw new ErroHttp(404, 'Título não encontrado')
}

/**
 * Resgate. O total encerra o título com o valor recebido; o parcial separa a
 * parte resgatada num título encerrado e deixa o resto rendendo, já que o valor
 * é proporcional ao aplicado.
 */
export async function resgatar(userId: string, id: string, r: { data: string; valor: number; tudo: boolean }): Promise<void> {
  const t = await tituloDoUsuario(userId, id)
  if (t.encerradoEm) throw new ErroHttp(409, 'Esse título já foi resgatado')
  if (r.data < t.inicio) throw new ErroHttp(400, `A aplicação foi em ${ddmm(t.inicio)}: o resgate não pode ser antes`)
  if (r.tudo) {
    await pool.query('UPDATE fixed_incomes SET closed_on = ?, closed_amount = ? WHERE id = ?', [r.data, r.valor, id])
    return
  }

  const bruto = valorBruto(t, r.data, await seriesPara([t]))
  if (bruto === null) throw new ErroHttp(503, 'Não consegui consultar o índice no Banco Central agora. Tente de novo em instantes')
  if (r.valor >= bruto) throw new ErroHttp(400, 'O valor é maior que o saldo do título nesse dia. Para encerrar, escolha resgatar tudo')
  const parte = centavos(t.principal * (r.valor / bruto))
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    await conn.query('UPDATE fixed_incomes SET principal = principal - ? WHERE id = ?', [parte, id])
    await conn.query(
      `INSERT INTO fixed_incomes (user_id, name, kind, indexer, rate, principal, started_on, matures_on, tax_exempt, closed_on, closed_amount)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, t.nome, t.tipo, t.indexador, t.taxa, parte, t.inicio, t.vencimento, t.isento, r.data, r.valor],
    )
    await conn.commit()
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

export async function desfazerResgate(userId: string, id: string): Promise<void> {
  const [r]: any = await pool.query(
    'UPDATE fixed_incomes SET closed_on = NULL, closed_amount = NULL WHERE id = ? AND user_id = ? AND closed_on IS NOT NULL',
    [id, userId],
  )
  if (!r.affectedRows) throw new ErroHttp(404, 'Resgate não encontrado')
}
