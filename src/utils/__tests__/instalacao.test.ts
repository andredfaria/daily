import { describe, expect, it } from 'vitest'
import { formaDeInstalar } from '../instalacao'

const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'
const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15'
const base = { userAgent: mac, toques: 0, instalado: false, temEvento: false }

describe('formaDeInstalar', () => {
  it('já instalado ganha de tudo', () => {
    expect(formaDeInstalar({ ...base, userAgent: iphone, instalado: true, temEvento: true })).toBe('instalado')
  })

  it('usa o botão quando o navegador oferece', () => {
    expect(formaDeInstalar({ ...base, temEvento: true })).toBe('botao')
  })

  it('iPhone e iPad recebem o passo a passo', () => {
    expect(formaDeInstalar({ ...base, userAgent: iphone })).toBe('iphone')
    expect(formaDeInstalar({ ...base, toques: 5 })).toBe('iphone')
  })

  it('navegador que não instala não mostra nada', () => {
    expect(formaDeInstalar(base)).toBe('nenhuma')
  })
})
