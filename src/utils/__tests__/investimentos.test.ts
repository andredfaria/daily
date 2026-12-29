import { describe, expect, it } from 'vitest'
import type { AlocacaoAlvo } from '../../types'
import { formatComSinal, formatPreco, formatQuantidade } from '../format'
import { compararComMeta, sugerirAporte, temMeta } from '../rebalanceamento'
import { rotuloTaxa } from '../rendaFixa'

const classes = (stock: number, fii: number, crypto: number, renda_fixa: number): AlocacaoAlvo => ({ stock, fii, crypto, renda_fixa })
const soma = (partes: Array<{ valor: number }>) => Math.round(partes.reduce((s, p) => s + p.valor, 0) * 100) / 100
// Intl separa o símbolo do número com espaço não separável.
const simples = (s: string) => s.replace(/\u00a0/g, ' ')

describe('compararComMeta', () => {
  it('mostra quanto falta e quanto passou em cada classe', () => {
    expect(compararComMeta(classes(600, 400, 0, 0), classes(50, 30, 0, 20))).toEqual([
      { classe: 'stock', valor: 600, pct: 60, alvoPct: 50, diferenca: -100 },
      { classe: 'fii', valor: 400, pct: 40, alvoPct: 30, diferenca: -100 },
      { classe: 'renda_fixa', valor: 0, pct: 0, alvoPct: 20, diferenca: 200 },
    ])
  })

  it('carteira vazia não divide por zero', () => {
    expect(compararComMeta(classes(0, 0, 0, 0), classes(100, 0, 0, 0))).toEqual([
      { classe: 'stock', valor: 0, pct: 0, alvoPct: 100, diferenca: 0 },
    ])
  })
})

describe('sugerirAporte', () => {
  it('aporte pequeno vai só para o que está abaixo da meta', () => {
    expect(sugerirAporte(classes(800, 200, 0, 0), classes(50, 50, 0, 0), 100)).toEqual([{ classe: 'fii', valor: 100 }])
  })

  it('aporte que fecha a conta deixa a carteira na meta', () => {
    const valores = classes(600, 400, 0, 0)
    const alvo = classes(50, 30, 0, 20)
    const partes = sugerirAporte(valores, alvo, 1000)
    expect(partes).toEqual([{ classe: 'stock', valor: 400 }, { classe: 'renda_fixa', valor: 400 }, { classe: 'fii', valor: 200 }])
    expect(soma(partes)).toBe(1000)
  })

  it('divide na proporção do que falta quando não cobre tudo, sem perder centavo', () => {
    const partes = sugerirAporte(classes(1000, 0, 0, 0), classes(40, 20, 20, 20), 100)
    expect(soma(partes)).toBe(100)
    expect(partes.map((p) => p.classe)).not.toContain('stock')
    expect(partes[0].valor).toBe(33.34)
  })

  it('sem meta ou sem aporte não sugere nada', () => {
    expect(sugerirAporte(classes(1, 0, 0, 0), classes(0, 0, 0, 0), 100)).toEqual([])
    expect(sugerirAporte(classes(1, 0, 0, 0), classes(100, 0, 0, 0), 0)).toEqual([])
    expect(temMeta(classes(0, 0, 0, 0))).toBe(false)
  })
})

describe('textos', () => {
  it('descreve a taxa do título', () => {
    expect(rotuloTaxa('cdi', 110)).toBe('110% do CDI')
    expect(rotuloTaxa('pre', 12.5)).toBe('12,5% ao ano')
    expect(rotuloTaxa('ipca', 6.2)).toBe('IPCA + 6,2% ao ano')
    expect(rotuloTaxa('ipca', 0)).toBe('IPCA')
    expect(rotuloTaxa('selic', 0)).toBe('Selic')
    expect(rotuloTaxa('selic', 0.0523)).toBe('Selic + 0,0523% ao ano')
  })

  it('preço de cripto barata mantém as casas', () => {
    expect(simples(formatPreco(0.00012345))).toBe('R$ 0,00012345')
    expect(simples(formatPreco(35.126))).toBe('R$ 35,13')
    expect(formatQuantidade(0.005)).toBe('0,005')
  })

  it('valor com sinal', () => {
    expect(simples(formatComSinal(-10))).toBe('−R$ 10,00')
    expect(simples(formatComSinal(10))).toBe('+R$ 10,00')
    expect(simples(formatComSinal(0))).toBe('R$ 0,00')
  })
})
