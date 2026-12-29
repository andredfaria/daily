import { arquivoCsv, celulaCsv, linhaCsv } from '../csv'

describe('csv', () => {
  it('número sai com vírgula decimal, sem milhar', () => {
    expect(celulaCsv(1234.5)).toBe('1234,5')
    expect(celulaCsv(-12.34)).toBe('-12,34')
  })

  it('texto com separador, aspas ou quebra de linha fica em uma célula só', () => {
    expect(celulaCsv('a;b')).toBe('"a;b"')
    expect(celulaCsv('diz "oi"')).toBe('"diz ""oi"""')
    expect(celulaCsv('uma\r\nduas')).toBe('"uma\r\nduas"')
  })

  it('texto que parece fórmula não vira cálculo', () => {
    expect(celulaCsv('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"')
    expect(celulaCsv('+55 11')).toBe("'+55 11")
  })

  it('arquivo com BOM e CRLF', () => {
    expect(arquivoCsv([linhaCsv('Data', 'Valor'), linhaCsv('01/12/2026', null)])).toBe('\uFEFFData;Valor\r\n01/12/2026;\r\n')
  })
})
