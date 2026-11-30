import { limitarParcelas, parcelamentoEncerrado, DIAS_PARA_ENCERRAR_SEM_PAGAMENTO } from '../contaParcelada'

describe('limitarParcelas', () => {
  const hoje = '2026-11-30'

  it('sem total devolve as datas como vieram', () => {
    expect(limitarParcelas(['2026-11-10', '2026-12-10'], null, 0, hoje)).toEqual(['2026-11-10', '2026-12-10'])
  })

  it('corta no total e descarta data no passado', () => {
    const novas = ['2026-11-10', '2026-12-10', '2027-01-10', '2027-02-10', '2027-03-10']
    expect(limitarParcelas(novas, 3, 0, hoje)).toEqual(['2026-12-10', '2027-01-10', '2027-02-10'])
  })

  it('desconta as parcelas que a conta já tem', () => {
    expect(limitarParcelas(['2027-01-10', '2027-02-10'], 3, 2, hoje)).toEqual(['2027-01-10'])
  })

  it('não gera nada quando já tem todas (ou mais)', () => {
    expect(limitarParcelas(['2027-01-10'], 3, 3, hoje)).toEqual([])
    expect(limitarParcelas(['2027-01-10'], 3, 12, hoje)).toEqual([])
  })

  it('aceita vencimento hoje', () => {
    expect(limitarParcelas([hoje], 2, 0, hoje)).toEqual([hoje])
  })
})

describe('parcelamentoEncerrado', () => {
  const hoje = '2026-11-30'

  it('encerra quando todas foram geradas e pagas', () => {
    expect(parcelamentoEncerrado({ total: 3, geradas: 3, pagas: 3, ultimoVencimento: '2027-01-10' }, hoje)).toBe(true)
  })

  it('não encerra enquanto falta gerar parcela', () => {
    expect(parcelamentoEncerrado({ total: 3, geradas: 2, pagas: 2, ultimoVencimento: '2026-12-10' }, hoje)).toBe(false)
  })

  it('com parcela em aberto, espera a folga depois do último vencimento', () => {
    const base = { total: 3, geradas: 3, pagas: 2 }
    expect(parcelamentoEncerrado({ ...base, ultimoVencimento: '2026-11-10' }, hoje)).toBe(false)
    expect(parcelamentoEncerrado({ ...base, ultimoVencimento: '2026-10-31' }, hoje)).toBe(false)
    expect(parcelamentoEncerrado({ ...base, ultimoVencimento: '2026-10-30' }, hoje)).toBe(true)
    expect(DIAS_PARA_ENCERRAR_SEM_PAGAMENTO).toBe(30)
  })

  it('sem nenhuma ocorrência não encerra', () => {
    expect(parcelamentoEncerrado({ total: 3, geradas: 0, pagas: 0, ultimoVencimento: null }, hoje)).toBe(false)
  })
})
