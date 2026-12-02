import { validarCompra, MAX_URL, MAX_NOTES } from '../expensePurchase'

describe('validarCompra', () => {
  it('retorna campo vazio quando nada foi enviado', () => {
    expect(validarCompra({})).toEqual({})
  })

  it('aceita os três campos válidos', () => {
    const r = validarCompra({
      kind: 'purchase',
      product_url: 'https://loja.com.br/produto/1',
      notes: 'Tamanho G, cor preta',
    })
    expect(r).toEqual({
      kind: 'purchase',
      product_url: 'https://loja.com.br/produto/1',
      notes: 'Tamanho G, cor preta',
    })
  })

  it('aceita kind expense (gasto comum)', () => {
    expect(validarCompra({ kind: 'expense' })).toEqual({ kind: 'expense' })
  })

  it('rejeita kind fora de expense/purchase', () => {
    expect(validarCompra({ kind: 'compra' })).toEqual({ erro: 'kind inválido' })
    expect(validarCompra({ kind: 42 })).toEqual({ erro: 'kind inválido' })
  })

  it('aceita http e https', () => {
    expect(validarCompra({ product_url: 'http://exemplo.com' })).toEqual({ product_url: 'http://exemplo.com' })
    expect(validarCompra({ product_url: 'https://exemplo.com/a?b=c' })).toEqual({ product_url: 'https://exemplo.com/a?b=c' })
  })

  it('rejeita URL fora de http(s)', () => {
    expect(validarCompra({ product_url: 'javascript:alert(1)' })).toHaveProperty('erro')
    expect(validarCompra({ product_url: 'ftp://exemplo.com' })).toHaveProperty('erro')
    expect(validarCompra({ product_url: 'loja.com.br/produto' })).toHaveProperty('erro')
    expect(validarCompra({ product_url: 'não é url' })).toHaveProperty('erro')
  })

  it('link vazio ou null vira null (limpa o campo)', () => {
    expect(validarCompra({ product_url: '' })).toEqual({ product_url: null })
    expect(validarCompra({ product_url: '   ' })).toEqual({ product_url: null })
    expect(validarCompra({ product_url: null })).toEqual({ product_url: null })
  })

  it('rejeita link acima do limite', () => {
    const prefixo = 'https://exemplo.com/'
    // No limite passa; um caractere além, não.
    expect(validarCompra({ product_url: prefixo + 'a'.repeat(MAX_URL - prefixo.length) })).not.toHaveProperty('erro')
    expect(validarCompra({ product_url: prefixo + 'a'.repeat(MAX_URL - prefixo.length + 1) })).toHaveProperty('erro')
  })

  it('observações vazias ou null viram null', () => {
    expect(validarCompra({ notes: '' })).toEqual({ notes: null })
    expect(validarCompra({ notes: '  ' })).toEqual({ notes: null })
    expect(validarCompra({ notes: null })).toEqual({ notes: null })
  })

  it('rejeita observações acima do limite', () => {
    expect(validarCompra({ notes: 'x'.repeat(MAX_NOTES + 1) })).toHaveProperty('erro')
    expect(validarCompra({ notes: 'x'.repeat(MAX_NOTES) })).toEqual({ notes: 'x'.repeat(MAX_NOTES) })
  })

  it('só altera o que veio no corpo (edição parcial)', () => {
    expect(validarCompra({ notes: 'ok' })).toEqual({ notes: 'ok' })
    expect(validarCompra({ product_url: 'https://x.com' })).toEqual({ product_url: 'https://x.com' })
  })
})
