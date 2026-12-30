import { describe, expect, it } from 'vitest'
import type { MetaEconomia, OrcamentoCategoria } from '../../types'
import { corDoOrcamento, textoDaMeta, textoOrcamento, textoVariacao } from '../planejamento'

// O Intl separa "R$" do número com espaço que não quebra.
const limpo = (s: string) => s.replace(/\u00a0/g, ' ')

const orcamento = (gasto: number, limite = 100): OrcamentoCategoria => ({
  category: 'lazer', limite, gasto, pct: Math.floor((gasto / limite) * 100), restante: limite - gasto,
})

const meta = (campos: Partial<MetaEconomia>): MetaEconomia => ({
  id: 'm', name: 'Viagem', icon: 'flight', target_amount: 1000, target_date: null, guardado: 400, depositos: [],
  pct: 40, falta: 600, concluida: false, atrasada: false, mesesRestantes: null, porMes: null, ...campos,
})

describe('limite por categoria', () => {
  it('muda de cor nos mesmos pontos do aviso do WhatsApp', () => {
    expect([79, 80, 99, 100, 130].map(corDoOrcamento)).toEqual(['primary', 'warning', 'warning', 'error', 'error'])
  })

  it('diz quanto sobra, quanto passou ou que acabou', () => {
    expect(limpo(textoOrcamento(orcamento(30)))).toBe('R$ 70,00 restantes')
    expect(limpo(textoOrcamento(orcamento(112.5)))).toBe('R$ 12,50 acima do limite')
    expect(textoOrcamento(orcamento(100))).toBe('Limite atingido')
  })
})

describe('textoVariacao', () => {
  it('diz para que lado fugiu e com o que comparou', () => {
    expect(limpo(textoVariacao({ pct: 35, media: 120, pagamentos: 3 }))).toBe('35% acima da média dos últimos 3 pagamentos (R$ 120,00)')
    expect(limpo(textoVariacao({ pct: -22, media: 90, pagamentos: 2 }))).toBe('22% abaixo da média dos últimos 2 pagamentos (R$ 90,00)')
  })
})

describe('textoDaMeta', () => {
  it('sem data mostra só o que falta', () => {
    expect(limpo(textoDaMeta(meta({})))).toBe('Faltam R$ 600,00')
  })
  it('com data calcula por mês, menos no último', () => {
    expect(limpo(textoDaMeta(meta({ target_date: '2027-06-30', mesesRestantes: 6, porMes: 100 }))))
      .toBe('Faltam R$ 600,00 até 30/06/2027 · R$ 100,00 por mês')
    expect(limpo(textoDaMeta(meta({ target_date: '2026-12-31', mesesRestantes: 1, porMes: 600 }))))
      .toBe('Faltam R$ 600,00 até 31/12/2026, neste mês')
  })
  it('atrasada e concluída', () => {
    expect(limpo(textoDaMeta(meta({ target_date: '2026-11-30', atrasada: true })))).toBe('Faltam R$ 600,00 · a data era 30/11/2026')
    expect(textoDaMeta(meta({ concluida: true, falta: 0 }))).toBe('Meta alcançada')
  })
})
