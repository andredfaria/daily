/**
 * Razão das operações de um ativo. Compras, vendas e a posição informada, lidas
 * em ordem, dão a quantidade, o preço médio e o resultado de cada venda. A
 * posição define tudo do zero a partir do dia dela: é como entra quem já tinha
 * o ativo antes de usar o app, ou corrige um preço médio à mão.
 */
import { centavos } from './datas'

export type TipoOperacao = 'posicao' | 'compra' | 'venda'

export interface Operacao {
  id: string
  /** Desempata operações do mesmo dia: a ordem em que foram anotadas. */
  ordem: number
  tipo: TipoOperacao
  data: string
  quantidade: number
  /** Preço por unidade; na posição, o preço médio. */
  preco: number
  /** Corretagem e taxas da operação inteira. */
  custos: number
}

export interface Posicao {
  quantidade: number
  precoMedio: number
}

export interface VendaApurada {
  operacaoId: string
  data: string
  quantidade: number
  /** Valor da venda sem descontar taxas: é o que conta para o limite de isenção. */
  vendido: number
  resultado: number
  dayTrade: boolean
}

export interface Apuracao {
  posicao: Posicao
  vendas: VendaApurada[]
  /** Tudo o que já foi colocado no ativo, contando o que já foi vendido. */
  aplicado: number
  /** Primeira venda maior que o saldo do dia, se houver. */
  semSaldo: { data: string; disponivel: number } | null
}

// Quantidade tem até 8 casas; menos que isso é sobra de ponto flutuante.
const MINIMO = 1e-9
const soma = (valores: number[]): number => valores.reduce((s, v) => s + v, 0)

export interface OpcoesApuracao {
  /** Só o que aconteceu até este dia, inclusive. */
  ate?: string
  /** Compra e venda no mesmo dia são casadas à parte, como a Receita pede para ações. */
  dayTrade?: boolean
}

export function apurar(operacoes: Operacao[], { ate, dayTrade = false }: OpcoesApuracao = {}): Apuracao {
  const ordenadas = operacoes
    .filter((o) => !ate || o.data <= ate)
    .sort((a, b) => a.data.localeCompare(b.data) || a.ordem - b.ordem)

  let quantidade = 0
  let custo = 0
  let aplicado = 0
  let semSaldo: Apuracao['semSaldo'] = null
  const vendas: VendaApurada[] = []

  for (let i = 0; i < ordenadas.length;) {
    const op = ordenadas[i]
    if (op.tipo === 'posicao') {
      const novo = op.quantidade * op.preco
      aplicado += Math.max(0, novo - custo)
      quantidade = op.quantidade
      custo = novo
      i++
      continue
    }

    // No mesmo dia as compras vêm antes das vendas, na ordem que for: quem
    // anota a venda primeiro não pode ficar sem saldo por isso.
    const doDia: Operacao[] = []
    while (i < ordenadas.length && ordenadas[i].data === op.data && ordenadas[i].tipo !== 'posicao') doDia.push(ordenadas[i++])
    const compras = doDia.filter((o) => o.tipo === 'compra')
    const comprado = soma(compras.map((o) => o.quantidade))
    const pago = soma(compras.map((o) => o.quantidade * o.preco + o.custos))
    const vendido = soma(doDia.filter((o) => o.tipo === 'venda').map((o) => o.quantidade))
    const medioDoDia = comprado > 0 ? pago / comprado : 0

    let casado = dayTrade ? Math.min(comprado, vendido) : 0
    quantidade += comprado - casado
    custo += (comprado - casado) * medioDoDia
    aplicado += pago
    const medio = quantidade > MINIMO ? custo / quantidade : 0

    for (const venda of doDia.filter((o) => o.tipo === 'venda')) {
      const liquido = venda.preco - venda.custos / venda.quantidade
      const lancar = (qtd: number, base: number, ehDayTrade: boolean) => vendas.push({
        operacaoId: venda.id,
        data: venda.data,
        quantidade: qtd,
        vendido: centavos(qtd * venda.preco),
        resultado: centavos(qtd * (liquido - base)),
        dayTrade: ehDayTrade,
      })

      const noDia = Math.min(casado, venda.quantidade)
      casado -= noDia
      if (noDia > MINIMO) lancar(noDia, medioDoDia, true)

      const daPosicao = venda.quantidade - noDia
      if (daPosicao > MINIMO) {
        if (daPosicao > quantidade + MINIMO) semSaldo ??= { data: venda.data, disponivel: quantidade + noDia }
        lancar(daPosicao, medio, false)
        quantidade = Math.max(0, quantidade - daPosicao)
        custo = quantidade * medio
      }
    }
    if (quantidade <= MINIMO) quantidade = custo = 0
  }

  return {
    posicao: { quantidade, precoMedio: quantidade > 0 ? custo / quantidade : 0 },
    vendas,
    aplicado: centavos(aplicado),
    semSaldo,
  }
}

/** Resultado de cada venda somado por operação (uma venda pode ter parte day trade e parte comum). */
export function resultadoPorOperacao(vendas: VendaApurada[]): Map<string, { resultado: number; dayTrade: boolean }> {
  const porId = new Map<string, { resultado: number; dayTrade: boolean }>()
  for (const v of vendas) {
    const atual = porId.get(v.operacaoId)
    porId.set(v.operacaoId, {
      resultado: centavos((atual?.resultado ?? 0) + v.resultado),
      dayTrade: v.dayTrade || !!atual?.dayTrade,
    })
  }
  return porId
}
