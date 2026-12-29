import pool from '../db'
import { formatDateSaoPaulo } from './assetMath'
import { centavos } from './datas'
import { apurar } from './operacoes'
import { Razao, razoes } from './operacoesStore'
import { RelatorioIr, apurarMeses } from './relatorioIr'
import { calcularResgate, valorBruto } from './rendaFixa'
import { TituloGravado, seriesPara, titulosDoUsuario } from './rendaFixaStore'

/** Junta operações, proventos e renda fixa no relatório do ano-calendário. */
export async function relatorioIr(userId: string, ano: number): Promise<RelatorioIr & { anos: number[] }> {
  const hoje = formatDateSaoPaulo(new Date())
  const fimDoAno = `${ano}-12-31`
  const ate = fimDoAno < hoje ? fimDoAno : hoje
  const fimAnterior = `${ano - 1}-12-31`

  const [lista, [proventos], titulos, [[primeiro]]]: any = await Promise.all([
    razoes(userId),
    pool.query(
      `SELECT ticker, kind, SUM(amount) AS total FROM asset_dividends
        WHERE user_id = ? AND paid_on BETWEEN ? AND ? GROUP BY ticker, kind ORDER BY ticker, kind`,
      [userId, `${ano}-01-01`, ate],
    ),
    titulosDoUsuario(userId),
    pool.query(
      `SELECT YEAR(MIN(d)) AS ano FROM (
         SELECT MIN(traded_on) AS d FROM asset_operations WHERE user_id = ?
         UNION ALL SELECT MIN(paid_on) FROM asset_dividends WHERE user_id = ?
         UNION ALL SELECT MIN(started_on) FROM fixed_incomes WHERE user_id = ?) x`,
      [userId, userId, userId],
    ),
  ])

  const bens: RelatorioIr['bens'] = []
  const vendas: Parameters<typeof apurarMeses>[0] = []
  for (const r of lista as Razao[]) {
    const dayTrade = r.kind === 'stock'
    const agora = apurar(r.operacoes, { ate, dayTrade })
    const antes = apurar(r.operacoes, { ate: fimAnterior, dayTrade }).posicao
    vendas.push(...agora.vendas.map((venda) => ({ kind: r.kind, venda })))
    if (agora.posicao.quantidade > 0 || antes.quantidade > 0) {
      bens.push({
        ticker: r.ticker,
        kind: r.kind,
        quantidadeAnterior: antes.quantidade,
        custoAnterior: centavos(antes.quantidade * antes.precoMedio),
        quantidade: agora.posicao.quantidade,
        custo: centavos(agora.posicao.quantidade * agora.posicao.precoMedio),
      })
    }
  }

  const doAno = (titulos as TituloGravado[])
    .filter((t) => t.inicio <= ate && (!t.encerradoEm || t.encerradoEm >= `${ano}-01-01`))
  const series = await seriesPara(doAno)
  const rendaFixa = doAno.map((t) => {
    const encerrado = !!t.encerradoEm && t.encerradoEm <= ate
    const resgate = encerrado ? calcularResgate(t.principal, t.valorEncerrado ?? t.principal, t.inicio, t.encerradoEm!, t.isento) : null
    return {
      nome: t.nome,
      aplicado: t.principal,
      saldoAnterior: t.inicio > fimAnterior ? 0 : valorBruto(t, fimAnterior, series),
      saldo: encerrado ? 0 : valorBruto(t, ate, series),
      resgatado: resgate?.bruto ?? 0,
      rendimento: resgate?.rendimento ?? 0,
      imposto: resgate?.ir ?? 0,
    }
  })

  const anoAtual = Number(hoje.slice(0, 4))
  const anos: number[] = []
  for (let a = anoAtual; a >= Math.max(primeiro.ano ?? anoAtual, anoAtual - 9); a--) anos.push(a)

  return {
    ano, ate, anos,
    bens: bens.sort((a, b) => a.ticker.localeCompare(b.ticker)),
    proventos: proventos.map((p: any) => ({ ticker: p.ticker, tipo: p.kind, total: Number(p.total) })),
    // O prejuízo vem de anos anteriores: a conta passa por todos os meses e só o ano pedido aparece.
    meses: apurarMeses(vendas).filter((m) => m.mes.startsWith(String(ano))),
    rendaFixa,
  }
}
