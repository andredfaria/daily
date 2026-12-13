import { describe, it, expect } from 'vitest'
import {
  agruparMilhar,
  clampNumber,
  contarDigitos,
  formatNumericInput,
  interpretarNumeroColado,
  mascaraMoeda,
  normalizeNumericInput,
  parseNumericInput,
  posicaoDoCursor,
  sanitizeNumericInput,
  stepNumericInput,
  stripGrouping,
} from '../numberInput'

describe('sanitizeNumericInput', () => {
  it('mantém o campo vazio quando o usuário apaga tudo', () => {
    expect(sanitizeNumericInput('')).toBe('')
  })

  it('não gruda zero na frente do que foi digitado', () => {
    // O bug original: estado numérico virava 0 e o próximo dígito colava nele.
    expect(sanitizeNumericInput('05')).toBe('5')
    expect(sanitizeNumericInput('007')).toBe('7')
    expect(sanitizeNumericInput('0100')).toBe('100')
  })

  it('preserva o zero sozinho e o zero antes da vírgula', () => {
    expect(sanitizeNumericInput('0')).toBe('0')
    expect(sanitizeNumericInput('0,')).toBe('0,')
    expect(sanitizeNumericInput('00,5')).toBe('0,5')
    expect(sanitizeNumericInput(',5')).toBe('0,5')
  })

  it('descarta letras e símbolos', () => {
    expect(sanitizeNumericInput('12ab3')).toBe('123')
    expect(sanitizeNumericInput('1e5')).toBe('15')
    expect(sanitizeNumericInput('R$ 42,90')).toBe('42,90')
    expect(sanitizeNumericInput('--12')).toBe('12')
  })

  it('aceita ponto como separador decimal e normaliza para vírgula', () => {
    expect(sanitizeNumericInput('12.5')).toBe('12,5')
  })

  it('ignora separadores extras em vez de aceitar dois decimais', () => {
    expect(sanitizeNumericInput('1,2,3')).toBe('1,23')
  })

  it('corta casas decimais acima do limite do campo', () => {
    expect(sanitizeNumericInput('12,3456', { decimals: 2 })).toBe('12,34')
    expect(sanitizeNumericInput('0,00000001234', { decimals: 8 })).toBe('0,00000001')
  })

  it('encerra o número na vírgula quando o campo é inteiro', () => {
    expect(sanitizeNumericInput('12,5', { decimals: 0 })).toBe('12')
    expect(sanitizeNumericInput('31', { decimals: 0 })).toBe('31')
  })

  it('só aceita sinal negativo quando o campo permite', () => {
    expect(sanitizeNumericInput('-12')).toBe('12')
    expect(sanitizeNumericInput('-12', { allowNegative: true })).toBe('-12')
    expect(sanitizeNumericInput('-', { allowNegative: true })).toBe('')
  })

  it('limita o tamanho da parte inteira', () => {
    expect(sanitizeNumericInput('123456789012345', { maxIntegerDigits: 4 })).toBe('1234')
  })

  it('entende valor colado com separador de milhar', () => {
    expect(sanitizeNumericInput('1.234.567,89')).toBe('1234567,89')
  })
})

describe('interpretarNumeroColado', () => {
  it('ignora moeda e espaços antes de olhar os separadores', () => {
    // O bug: "R$ 1.234,56" colado virava 1,23.
    expect(interpretarNumeroColado('R$ 1.234,56')).toBe('1234,56')
    expect(interpretarNumeroColado('R$\u00a01.234,56')).toBe('1234,56')
    expect(interpretarNumeroColado('2.500,00 BRL')).toBe('2500,00')
    expect(interpretarNumeroColado('1 234,56')).toBe('1234,56')
    expect(interpretarNumeroColado('R$ 12.345')).toBe('12345')
  })

  it('entende o formato americano', () => {
    expect(interpretarNumeroColado('1,234.56')).toBe('1234,56')
    expect(interpretarNumeroColado('$1,234,567')).toBe('1234567')
    expect(interpretarNumeroColado('1234.56')).toBe('1234,56')
  })

  it('distingue milhar de decimal pelo agrupamento', () => {
    expect(interpretarNumeroColado('1.234')).toBe('1234')
    expect(interpretarNumeroColado('1.234.567')).toBe('1234567')
    expect(interpretarNumeroColado('1,234')).toBe('1,234')
    expect(interpretarNumeroColado('0.123')).toBe('0,123')
    expect(interpretarNumeroColado('0.00012345')).toBe('0,00012345')
    expect(interpretarNumeroColado('42,9')).toBe('42,9')
  })

  it('preserva o sinal negativo, inclusive o contábil', () => {
    expect(interpretarNumeroColado('-R$ 50,00')).toBe('-50,00')
    expect(interpretarNumeroColado('R$ -50,00')).toBe('-50,00')
    expect(interpretarNumeroColado('(50,00)')).toBe('-50,00')
  })

  it('descarta separador pendurado no fim', () => {
    expect(interpretarNumeroColado('R$ 10,')).toBe('10')
    expect(interpretarNumeroColado('Total: 99.')).toBe('99')
  })

  it('devolve null quando não há número', () => {
    expect(interpretarNumeroColado('')).toBeNull()
    expect(interpretarNumeroColado('R$ ,')).toBeNull()
  })
})

describe('stripGrouping', () => {
  it('remove o ponto de milhar apenas no formato agrupado', () => {
    expect(stripGrouping('1.234,56')).toBe('1234,56')
    expect(stripGrouping('1.5')).toBe('1.5')
  })
})

describe('parseNumericInput', () => {
  it('devolve null enquanto não há número', () => {
    expect(parseNumericInput('')).toBeNull()
    expect(parseNumericInput(',')).toBeNull()
    expect(parseNumericInput('-')).toBeNull()
  })

  it('lê vírgula, ponto e milhar', () => {
    expect(parseNumericInput('12,5')).toBe(12.5)
    expect(parseNumericInput('12.5')).toBe(12.5)
    expect(parseNumericInput('1.234,56')).toBe(1234.56)
    expect(parseNumericInput('12,')).toBe(12)
  })
})

describe('clampNumber', () => {
  it('prende o valor na faixa', () => {
    expect(clampNumber(45, 1, 31)).toBe(31)
    expect(clampNumber(0, 1, 31)).toBe(1)
    expect(clampNumber(10, 1, 31)).toBe(10)
  })
})

describe('formatNumericInput', () => {
  it('usa vírgula e não agrupa milhar', () => {
    expect(formatNumericInput(1234.5, 2)).toBe('1234,5')
    expect(formatNumericInput(1234.5, 2, { padDecimals: true })).toBe('1234,50')
    expect(formatNumericInput(0.005, 8)).toBe('0,005')
  })
})

describe('agruparMilhar', () => {
  it('agrupa em três a partir da direita', () => {
    expect(agruparMilhar('1234567')).toBe('1.234.567')
    expect(agruparMilhar('12')).toBe('12')
    expect(agruparMilhar('0')).toBe('0')
  })
})

describe('mascaraMoeda', () => {
  it('mantém o campo vazio', () => {
    expect(mascaraMoeda('')).toBe('')
    expect(mascaraMoeda('abc')).toBe('')
  })

  it('os dígitos entram pela direita: os centavos são sempre as duas últimas casas', () => {
    expect(mascaraMoeda('5')).toBe('0,05')
    expect(mascaraMoeda('56')).toBe('0,56')
    expect(mascaraMoeda('1234')).toBe('12,34')
    expect(mascaraMoeda('123456')).toBe('1.234,56')
  })

  it('formata o milhar ao vivo', () => {
    expect(mascaraMoeda('1000')).toBe('10,00')
    expect(mascaraMoeda('100000')).toBe('1.000,00')
    expect(mascaraMoeda('1000000')).toBe('10.000,00')
    expect(mascaraMoeda('1234567890')).toBe('12.345.678,90')
  })

  it('descarta letras e símbolos e derruba o zero à esquerda', () => {
    expect(mascaraMoeda('R$ 42,90')).toBe('42,90')
    expect(mascaraMoeda('12ab3')).toBe('1,23')
    expect(mascaraMoeda('01234')).toBe('12,34')
    expect(mascaraMoeda('0')).toBe('0,00')
    expect(mascaraMoeda('00')).toBe('0,00')
  })

  it('é idempotente: reaplicar sobre o próprio resultado não muda nada', () => {
    for (const texto of ['', '0', '5', '1234', '123456', '1234567890123456']) {
      const um = mascaraMoeda(texto)
      expect(mascaraMoeda(um)).toBe(um)
    }
  })

  it('limita a parte inteira a 12 dígitos', () => {
    // 15 dígitos → os 14 primeiros sobrevivem: 12 inteiros + 2 centavos.
    expect(mascaraMoeda('123456789012345')).toBe('123.456.789.012,34')
  })

  it('respeita a quantidade de casas informada', () => {
    expect(mascaraMoeda('12345678', 8)).toBe('0,12345678')
    expect(mascaraMoeda('1234', 0)).toBe('1.234')
  })

  it('nenhuma tecla de dígito é descartada', () => {
    // O bug do campo de valor: com os centavos cheios, digitar no fim não
    // mudava nada e o usuário tinha que apagar para trocar o valor.
    let campo = ''
    for (const tecla of '1234567890') {
      const proximo = mascaraMoeda(campo + tecla)
      expect(proximo).not.toBe(campo)
      campo = proximo
    }
    expect(campo).toBe('12.345.678,90')
  })

  it('o valor mascarado continua legível para o parse', () => {
    expect(parseNumericInput(mascaraMoeda('123456'))).toBe(1234.56)
    expect(parseNumericInput(mascaraMoeda('5'))).toBe(0.05)
    expect(parseNumericInput(mascaraMoeda('0'))).toBe(0)
  })
})

describe('contarDigitos', () => {
  it('conta só os dígitos', () => {
    expect(contarDigitos('1.234,56')).toBe(6)
    expect(contarDigitos('abc')).toBe(0)
    expect(contarDigitos('')).toBe(0)
  })
})

describe('posicaoDoCursor', () => {
  it('devolve o fim quando não há dígito à direita', () => {
    expect(posicaoDoCursor('1.234,56', 0)).toBe('1.234,56'.length)
    expect(posicaoDoCursor('', 0)).toBe(0)
  })

  it('mantém a mesma quantidade de dígitos à direita do cursor', () => {
    const texto = '1.234,56'
    expect(posicaoDoCursor(texto, 2)).toBe(6)
    expect(posicaoDoCursor(texto, 6)).toBe(0)
    expect(posicaoDoCursor(texto, 99)).toBe(0)
  })
})

describe('normalizeNumericInput', () => {
  it('mantém vazio o campo que o usuário limpou', () => {
    expect(normalizeNumericInput('')).toBe('')
    expect(normalizeNumericInput(',')).toBe('')
  })

  it('fecha a vírgula solta e completa centavos em dinheiro', () => {
    expect(normalizeNumericInput('12,', { decimals: 2, padDecimals: true })).toBe('12,00')
    expect(normalizeNumericInput('1234,5', { decimals: 2, padDecimals: true })).toBe('1234,50')
  })

  it('aplica min e max ao sair do campo', () => {
    expect(normalizeNumericInput('45', { decimals: 0, min: 1, max: 31 })).toBe('31')
    expect(normalizeNumericInput('0', { decimals: 0, min: 1, max: 31 })).toBe('1')
  })

  it('não infla quantidade fracionária com zeros', () => {
    expect(normalizeNumericInput('0,005', { decimals: 8 })).toBe('0,005')
  })
})

describe('stepNumericInput', () => {
  it('incrementa a partir do valor atual', () => {
    expect(stepNumericInput('10', 1, { decimals: 0, min: 1, max: 31 })).toBe('11')
    expect(stepNumericInput('31', 1, { decimals: 0, min: 1, max: 31 })).toBe('31')
  })

  it('parte do mínimo quando o campo está vazio', () => {
    expect(stepNumericInput('', 1, { decimals: 0, min: 1, max: 31 })).toBe('2')
    expect(stepNumericInput('', 1, { decimals: 2 })).toBe('1')
  })

  it('não acumula erro de ponto flutuante', () => {
    expect(stepNumericInput('0,1', 0.2, { decimals: 2 })).toBe('0,3')
  })
})
