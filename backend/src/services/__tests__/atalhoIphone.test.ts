import {
  ehTokenAtalho,
  gerarTokenAtalho,
  inicioDoToken,
  lerGastoDoAtalho,
  textoGastoLancado,
  validarNomeToken,
} from '../atalhoIphone'
import { montarCategorias } from '../expenseCategories'
import { ehTokenLegado } from '../sessionToken'

describe('gerarTokenAtalho', () => {
  it('tem prefixo rtn_ e 256 bits em base64url', () => {
    const t = gerarTokenAtalho()
    expect(t).toMatch(/^rtn_[A-Za-z0-9_-]{43}$/)
    expect(ehTokenAtalho(t)).toBe(true)
    expect(ehTokenLegado(t)).toBe(false)
  })

  it('não repete', () => {
    expect(gerarTokenAtalho()).not.toBe(gerarTokenAtalho())
  })
})

describe('ehTokenAtalho', () => {
  it('recusa token de sessão, vazio e outros tipos', () => {
    expect(ehTokenAtalho('A'.repeat(43))).toBe(false)
    expect(ehTokenAtalho('rtn_curto')).toBe(false)
    expect(ehTokenAtalho('')).toBe(false)
    expect(ehTokenAtalho(null)).toBe(false)
    expect(ehTokenAtalho(123)).toBe(false)
  })
})

describe('inicioDoToken', () => {
  it('mostra só o prefixo e 4 caracteres', () => {
    expect(inicioDoToken('rtn_abcdefghij')).toBe('rtn_abcd')
  })
})

describe('validarNomeToken', () => {
  it('padrão iPhone quando vazio', () => {
    expect(validarNomeToken(undefined)).toEqual({ nome: 'iPhone' })
    expect(validarNomeToken('   ')).toEqual({ nome: 'iPhone' })
  })

  it('limpa espaços e limita tamanho', () => {
    expect(validarNomeToken('  iPhone   do  André ')).toEqual({ nome: 'iPhone do André' })
    expect(validarNomeToken('x'.repeat(61))).toHaveProperty('erro')
    expect(validarNomeToken(5)).toHaveProperty('erro')
  })
})

describe('lerGastoDoAtalho', () => {
  const categorias = montarCategorias([])

  it('texto livre igual ao /gasto', () => {
    expect(lerGastoDoAtalho({ texto: '45,90 mercado' }, categorias)).toEqual({
      valor: 45.9,
      descricao: 'mercado',
      categoria: 'alimentação',
    })
    expect(lerGastoDoAtalho({ texto: 'presente #lazer 80' }, categorias)).toMatchObject({ valor: 80, categoria: 'lazer' })
  })

  it('texto sem valor dá erro', () => {
    expect(lerGastoDoAtalho({ texto: 'mercado' }, categorias)).toHaveProperty('erro')
  })

  it('campos separados, valor número ou texto', () => {
    expect(lerGastoDoAtalho({ valor: 12.5, descricao: 'uber' }, categorias)).toEqual({
      valor: 12.5,
      descricao: 'uber',
      categoria: 'transporte',
    })
    expect(lerGastoDoAtalho({ valor: '1.234,56', descricao: 'tv' }, categorias)).toMatchObject({ valor: 1234.56 })
    expect(lerGastoDoAtalho({ valor: 'R$ 30' }, categorias)).toEqual({
      valor: 30,
      descricao: 'Sem descrição',
      categoria: 'outro',
    })
  })

  it('categoria informada por nome, sem acento', () => {
    expect(lerGastoDoAtalho({ valor: '50', descricao: 'consulta', categoria: 'Saude' }, categorias)).toMatchObject({
      categoria: 'saúde',
    })
  })

  it('categoria inexistente cai na dedução pela descrição', () => {
    expect(lerGastoDoAtalho({ valor: '20', descricao: 'pizza', categoria: 'xyz' }, categorias)).toMatchObject({
      categoria: 'restaurante',
    })
  })

  it('valor inválido, zero ou ausente', () => {
    expect(lerGastoDoAtalho({ valor: 'abc' }, categorias)).toHaveProperty('erro')
    expect(lerGastoDoAtalho({ valor: 0 }, categorias)).toHaveProperty('erro')
    expect(lerGastoDoAtalho({}, categorias)).toHaveProperty('erro')
    expect(lerGastoDoAtalho(null, categorias)).toHaveProperty('erro')
  })
})

describe('textoGastoLancado', () => {
  it('uma linha com gasto, categoria e total do mês', () => {
    const t = textoGastoLancado({ valor: 45.9, descricao: 'mercado', categoria: 'alimentação' }, 1234.5, 'Alimentação')
    expect(t).toBe('Anotado: mercado — R$ 45,90 (Alimentação). Gastos do mês: R$ 1.234,50')
  })
})
