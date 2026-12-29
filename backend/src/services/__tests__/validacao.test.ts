import { z } from 'zod'
import {
  corpoAtivo, corpoConta, corpoGasto, corpoMetodoDePagamento, dataISO, dinheiro, dinheiroOuZero,
  mensagemDoErro, mesISO, texto, textoOpcional, validarCorpo,
} from '../validacao'

const erroDe = (schema: z.ZodType, valor: unknown): string | null => {
  const r = schema.safeParse(valor)
  return r.success ? null : mensagemDoErro(r.error)
}

describe('campos', () => {
  it('dinheiro aceita número e texto em pt-BR, arredondado em centavos', () => {
    expect(dinheiro.parse(45.999)).toBe(46)
    expect(dinheiro.parse('1.234,56')).toBe(1234.56)
    expect(erroDe(dinheiro, 0)).toBe('Informe um valor maior que zero')
    expect(erroDe(dinheiro, 'abc')).toBe('Valor inválido')
    expect(erroDe(dinheiro, Infinity)).not.toBeNull()
    expect(erroDe(dinheiro, 1e12)).toBe('Valor inválido')
    expect(dinheiroOuZero.parse(0)).toBe(0)
    expect(erroDe(dinheiroOuZero, -1)).toBe('O valor não pode ser negativo')
  })

  it('data e mês precisam existir', () => {
    expect(dataISO.parse('2028-02-29')).toBe('2028-02-29')
    expect(erroDe(dataISO, '2027-02-29')).toMatch(/Data inválida/)
    expect(erroDe(mesISO, '2026-13')).toMatch(/Mês inválido/)
  })

  it('texto apara, exige e limita', () => {
    expect(texto(10, 'Nome').parse('  a  ')).toBe('a')
    expect(erroDe(texto(10, 'Nome'), '   ')).toBe('Nome: preencha este campo')
    expect(erroDe(texto(3, 'Nome'), 'abcd')).toBe('Nome: no máximo 3 caracteres')
    expect(textoOpcional(5).parse('  ')).toBeNull()
    expect(textoOpcional(5).parse(null)).toBeNull()
  })
})

describe('mensagens', () => {
  it('genérica leva o nome do campo e fala pt-BR', () => {
    const s = z.object({ hora: z.number().int().min(0).max(23), tipo: z.enum(['a', 'b']) })
    expect(erroDe(s, { tipo: 'a' })).toBe('hora: campo obrigatório')
    expect(erroDe(s, { hora: 24, tipo: 'a' })).toBe('hora: deve ser no máximo 23')
    expect(erroDe(s, { hora: 'x', tipo: 'a' })).toBe('hora: tipo inválido')
    expect(erroDe(s, { hora: 1, tipo: 'c' })).toBe('tipo: use um de: a, b')
  })

  it('middleware responde 400 ou troca o corpo pelo validado', () => {
    const schema = z.object({ nome: texto(10, 'Nome') })
    const res: any = { status: jest.fn().mockReturnThis(), json: jest.fn() }
    const next = jest.fn()
    validarCorpo(schema)({ body: { nome: '' } } as any, res, next)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(next).not.toHaveBeenCalled()
    const req: any = { body: { nome: ' ok ', intruso: 1 } }
    validarCorpo(schema)(req, res, next)
    expect(next).toHaveBeenCalledTimes(1)
    expect(req.body).toEqual({ nome: 'ok' })
  })
})

describe('formato das rotas de conta, gasto e ativo', () => {
  it('passa o corpo que a tela manda hoje, com texto no lugar de número', () => {
    const conta = {
      name: 'Luz', amount: '150,00', recurrence_type: 'monthly', recurrence_day_of_month: '10',
      due_date: null, is_active: 1, is_fixed: false, installments: '', category: null, description: '',
    }
    expect(corpoConta.parse(conta)).toMatchObject(conta)
    expect(corpoGasto.parse({ amount: '45,90', description: 'mercado', category: '' })).toBeTruthy()
    expect(corpoAtivo.parse({ ticker: 'PETR4', quantity: 10, target_price: null, is_active: true })).toMatchObject({ is_active: true })
  })

  it('campo ausente no PATCH continua ausente', () => {
    expect(corpoConta.parse({ amount: 10 })).toEqual({ amount: 10 })
  })

  it('barra o que virava 500 no banco', () => {
    expect(erroDe(corpoConta, { name: 'x'.repeat(300) })).toBe('name: no máximo 255 caracteres')
    expect(erroDe(corpoConta, { due_date: '2026-02-31' })).toMatch(/Data inválida/)
    expect(erroDe(corpoConta, { name: { $gt: '' } })).toBe('name: tipo inválido')
    expect(erroDe(corpoGasto, { category: ['a'] })).toBe('category: tipo inválido')
    expect(erroDe(corpoAtivo, { quantity: {} })).toBe('quantity: valor inválido')
    expect(erroDe(corpoMetodoDePagamento, { type: 'ted' })).toBe('type: use um de: pix, boleto')
  })

  it('data vazia vira null e ISO com hora vira só o dia', () => {
    expect(corpoConta.parse({ due_date: '' })).toEqual({ due_date: null })
    expect(corpoConta.parse({ due_date: '2026-12-26T00:00:00.000Z' })).toEqual({ due_date: '2026-12-26' })
  })
})
