import { chegouPorHttps, lerCookie, pedidoDoApp } from '../cookieSessao'

describe('lerCookie', () => {
  it('acha o cookie entre outros, sem confundir nome parecido', () => {
    expect(lerCookie('a=1; rotina_sessao=abc_-9; b=2', 'rotina_sessao')).toBe('abc_-9')
    expect(lerCookie('x_rotina_sessao=abc', 'rotina_sessao')).toBeNull()
  })

  it('vazio, ausente ou quebrado vira null', () => {
    expect(lerCookie(undefined, 'rotina_sessao')).toBeNull()
    expect(lerCookie('rotina_sessao=', 'rotina_sessao')).toBeNull()
    expect(lerCookie('rotina_sessao', 'rotina_sessao')).toBeNull()
  })
})

describe('chegouPorHttps', () => {
  it('segue o primeiro valor do proxy', () => {
    expect(chegouPorHttps('https, http', false)).toBe(true)
    expect(chegouPorHttps('http', true)).toBe(false)
  })

  it('sem o cabeçalho, só produção conta como HTTPS', () => {
    expect(chegouPorHttps(undefined, true)).toBe(true)
    expect(chegouPorHttps(undefined, false)).toBe(false)
  })
})

describe('pedidoDoApp', () => {
  it('leitura passa; gravação só com cabeçalho que outra origem não consegue mandar', () => {
    expect(pedidoDoApp('GET', {})).toBe(true)
    expect(pedidoDoApp('POST', {})).toBe(false)
    expect(pedidoDoApp('DELETE', { 'content-type': 'text/plain' })).toBe(false)
    expect(pedidoDoApp('POST', { 'x-rotina': '1' })).toBe(true)
    expect(pedidoDoApp('PATCH', { authorization: 'Bearer x' })).toBe(true)
  })
})
