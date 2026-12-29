/**
 * Apuração mensal de renda variável para o IR da pessoa física, com as regras
 * em vigor em 2026: ações 15% com isenção para vendas de até R$ 20 mil no mês
 * (Lei 11.033/2004), day trade e FII 20% sem isenção, cripto no Brasil 15% com
 * isenção até R$ 35 mil no mês (Lei 9.250/1995, art. 22). Prejuízo de ações,
 * day trade e FII compensa lucro seguinte do mesmo grupo; o de cripto, não.
 */
import type { AssetKind } from './assetMath'
import { arquivoCsv, linhaCsv } from './csv'
import { centavos } from './datas'
import type { VendaApurada } from './operacoes'

export type GrupoIr = 'acoes' | 'day_trade' | 'fii' | 'cripto'

export const LIMITE_ISENCAO: Partial<Record<GrupoIr, number>> = { acoes: 20_000, cripto: 35_000 }
export const ALIQUOTA: Record<GrupoIr, number> = { acoes: 15, day_trade: 20, fii: 20, cripto: 15 }
export const ROTULO_GRUPO: Record<GrupoIr, string> = {
  acoes: 'Ações', day_trade: 'Day trade de ações', fii: 'FIIs', cripto: 'Cripto',
}

export interface MesApurado {
  mes: string
  grupo: GrupoIr
  vendido: number
  /** Lucro (positivo) ou prejuízo do mês. */
  resultado: number
  isento: boolean
  /** Prejuízo de meses anteriores usado neste. */
  compensado: number
  base: number
  imposto: number
  /** Prejuízo que sobra para os próximos meses. */
  prejuizoAcumulado: number
}

export function grupoDaVenda(kind: AssetKind, venda: VendaApurada): GrupoIr {
  if (kind === 'fii') return 'fii'
  if (kind === 'crypto') return 'cripto'
  return venda.dayTrade ? 'day_trade' : 'acoes'
}

/** Um item por mês e grupo com venda, do mais antigo para o mais novo. */
export function apurarMeses(vendas: Array<{ kind: AssetKind; venda: VendaApurada }>): MesApurado[] {
  const porGrupo = new Map<GrupoIr, Map<string, VendaApurada[]>>()
  for (const { kind, venda } of vendas) {
    const grupo = grupoDaVenda(kind, venda)
    const meses = porGrupo.get(grupo) ?? new Map<string, VendaApurada[]>()
    const mes = venda.data.slice(0, 7)
    meses.set(mes, [...(meses.get(mes) ?? []), venda])
    porGrupo.set(grupo, meses)
  }

  const saida: MesApurado[] = []
  for (const [grupo, meses] of porGrupo) {
    let prejuizo = 0
    for (const mes of [...meses.keys()].sort()) {
      const doMes = meses.get(mes)!
      const vendido = centavos(doMes.reduce((s, v) => s + v.vendido, 0))
      const resultado = centavos(doMes.reduce((s, v) => s + v.resultado, 0))
      const limite = LIMITE_ISENCAO[grupo]
      const dentroDoLimite = limite !== undefined && vendido <= limite

      // Em cripto cada venda é um ganho de capital próprio: a perda de uma não abate o lucro da outra.
      const lucro = grupo === 'cripto' ? doMes.reduce((s, v) => s + Math.max(0, v.resultado), 0) : Math.max(0, resultado)
      const compensado = dentroDoLimite ? 0 : centavos(Math.min(prejuizo, lucro))
      const base = dentroDoLimite ? 0 : centavos(lucro - compensado)
      if (grupo !== 'cripto') prejuizo = centavos(prejuizo - compensado + Math.max(0, -resultado))

      saida.push({
        mes, grupo, vendido, resultado,
        isento: dentroDoLimite && resultado > 0,
        compensado, base,
        imposto: centavos(base * (ALIQUOTA[grupo] / 100)),
        prejuizoAcumulado: prejuizo,
      })
    }
  }
  return saida.sort((a, b) => a.mes.localeCompare(b.mes) || a.grupo.localeCompare(b.grupo))
}

// ─── CSV ───────────────────────────────────────────────────────────────────

export type TipoProvento = 'dividendo' | 'jcp' | 'rendimento'
export const ROTULO_PROVENTO: Record<TipoProvento, string> = {
  dividendo: 'Dividendo', jcp: 'JCP', rendimento: 'Rendimento de FII',
}

export interface BemIr {
  ticker: string
  kind: AssetKind
  quantidadeAnterior: number
  custoAnterior: number
  quantidade: number
  custo: number
}

export interface TituloIr {
  nome: string
  aplicado: number
  /** Saldo bruto estimado no fim de cada ano; null quando o índice não estava disponível. */
  saldoAnterior: number | null
  saldo: number | null
  /** Resgates do ano. */
  resgatado: number
  rendimento: number
  imposto: number
}

export interface RelatorioIr {
  ano: number
  /** Último dia considerado: 31/12 ou hoje, no ano corrente. */
  ate: string
  bens: BemIr[]
  proventos: Array<{ ticker: string; tipo: TipoProvento; total: number }>
  meses: MesApurado[]
  rendaFixa: TituloIr[]
}

const ROTULO_ATIVO: Record<AssetKind, string> = { stock: 'Ação', fii: 'FII', crypto: 'Cripto' }

/** Relatório em CSV, para abrir na planilha. */
export function csvDoRelatorio(r: RelatorioIr): string {
  const br = (d: string) => d.split('-').reverse().join('/')
  const anterior = `31/12/${r.ano - 1}`
  const linhas = [
    linhaCsv(`Relatório de investimentos para o IR — ano-calendário ${r.ano}`),
    linhaCsv(`Dados até ${br(r.ate)}. Estimativa feita com o que foi anotado no Rotina; confira com os informes da corretora e do banco.`),
    '',
    linhaCsv('BENS E DIREITOS (custo de aquisição)'),
    linhaCsv('Ativo', 'Tipo', `Quantidade em ${anterior}`, `Custo em ${anterior}`, `Quantidade em ${br(r.ate)}`, `Custo em ${br(r.ate)}`),
    ...r.bens.map((b) => linhaCsv(b.ticker, ROTULO_ATIVO[b.kind], b.quantidadeAnterior, b.custoAnterior, b.quantidade, b.custo)),
    '',
    linhaCsv('PROVENTOS RECEBIDOS'),
    linhaCsv('Ativo', 'Tipo', 'Total recebido'),
    ...r.proventos.map((p) => linhaCsv(p.ticker, ROTULO_PROVENTO[p.tipo], p.total)),
    '',
    linhaCsv('VENDAS POR MÊS'),
    linhaCsv('Mês', 'Grupo', 'Total vendido', 'Resultado', 'Isento', 'Prejuízo compensado', 'Base de cálculo', 'Imposto', 'Prejuízo a compensar'),
    ...r.meses.map((m) => linhaCsv(
      `${m.mes.slice(5)}/${m.mes.slice(0, 4)}`, ROTULO_GRUPO[m.grupo], m.vendido, m.resultado,
      m.isento ? 'Sim' : 'Não', m.compensado, m.base, m.imposto, m.prejuizoAcumulado,
    )),
    '',
    linhaCsv('RENDA FIXA'),
    linhaCsv('Título', 'Aplicado', `Saldo estimado em ${anterior}`, `Saldo estimado em ${br(r.ate)}`, 'Resgatado no ano', 'Rendimento dos resgates', 'IR retido estimado'),
    ...r.rendaFixa.map((t) => linhaCsv(t.nome, t.aplicado, t.saldoAnterior, t.saldo, t.resgatado, t.rendimento, t.imposto)),
  ]
  return arquivoCsv(linhas)
}
