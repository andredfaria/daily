import { compararComMedia } from '../variacaoContaMath'
import { linhaVariacao } from '../whatsappCommands'

describe('compararComMedia', () => {
  it('avisa acima e abaixo de 20%', () => {
    expect(compararComMedia(276, [200, 200, 200])).toEqual({ pct: 38, media: 200, pagamentos: 3 })
    expect(compararComMedia(100, [200, 200, 200])).toEqual({ pct: -50, media: 200, pagamentos: 3 })
  })

  it('cala dentro do normal, sem histórico ou com média zero', () => {
    expect(compararComMedia(240, [200, 200, 200])).toBeNull()
    expect(compararComMedia(400, [200, 200])).toBeNull()
    expect(compararComMedia(400, [0, 0, 0])).toBeNull()
  })

  it('usa só os 6 mais recentes e o limiar que a pessoa escolheu', () => {
    expect(compararComMedia(130, [100, 100, 100, 100, 100, 100, 900])).toEqual({ pct: 30, media: 100, pagamentos: 6 })
    expect(compararComMedia(130, [100, 100, 100], 30)).toBeNull()
    expect(compararComMedia(110, [100, 100, 100], 5)).toMatchObject({ pct: 10 })
  })
})

describe('linhaVariacao', () => {
  it('monta o texto', () => {
    expect(linhaVariacao({ pct: 38, media: 200, pagamentos: 6 })).toBe('📈 38% acima da média dos últimos 6 pagamentos (R$ 200,00)')
    expect(linhaVariacao({ pct: -50, media: 200, pagamentos: 3 })).toBe('📉 50% abaixo da média dos últimos 3 pagamentos (R$ 200,00)')
  })
})
