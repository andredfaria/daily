import { escolherOcorrenciaAtual, primeiroDiaDoMes, permiteVariasNoMes } from '../billPayment'

describe('primeiroDiaDoMes', () => {
  it('devolve o dia 1º do mês da data informada', () => {
    expect(primeiroDiaDoMes('2026-10-09')).toBe('2026-10-01')
    expect(primeiroDiaDoMes('2026-12-31')).toBe('2026-12-01')
    expect(primeiroDiaDoMes('2027-01-01')).toBe('2027-01-01')
  })
})

describe('permiteVariasNoMes', () => {
  it('só semanal e quinzenal permitem várias ocorrências/pagamentos no mês', () => {
    expect(permiteVariasNoMes('weekly')).toBe(true)
    expect(permiteVariasNoMes('biweekly')).toBe(true)
    for (const tipo of ['monthly', 'quarterly', 'semiannual', 'annual', 'once', null, undefined]) {
      expect(permiteVariasNoMes(tipo)).toBe(false)
    }
  })
})

describe('escolherOcorrenciaAtual', () => {
  const oc = (due_date: string, paga = false) => ({
    due_date,
    paid_at: paga ? '2026-10-02T12:00:00.000Z' : null,
  })

  it('mensal em aberto: o vencimento do mês', () => {
    expect(escolherOcorrenciaAtual([oc('2026-10-10'), oc('2026-11-10')], '2026-10-09', 'monthly')?.due_date)
      .toBe('2026-10-10')
  })

  it('mensal já paga: continua no vencimento do mês, não pula para o próximo', () => {
    expect(escolherOcorrenciaAtual([oc('2026-10-05', true), oc('2026-11-05')], '2026-10-09', 'monthly')?.due_date)
      .toBe('2026-10-05')
  })

  it('semanal: a primeira do mês ainda em aberto, mesmo atrasada', () => {
    const lista = [oc('2026-10-02', true), oc('2026-10-09'), oc('2026-10-16'), oc('2026-10-23')]
    expect(escolherOcorrenciaAtual(lista, '2026-10-12', 'weekly')?.due_date).toBe('2026-10-09')
  })

  it('quinzenal: pagar a primeira libera a próxima em aberto', () => {
    const lista = [oc('2026-10-02', true), oc('2026-10-16'), oc('2026-10-30')]
    expect(escolherOcorrenciaAtual(lista, '2026-10-12', 'biweekly')?.due_date).toBe('2026-10-16')
  })

  it('semanal com o mês todo pago: a última do mês', () => {
    const lista = [oc('2026-10-02', true), oc('2026-10-09', true), oc('2026-11-06')]
    expect(escolherOcorrenciaAtual(lista, '2026-10-12', 'weekly')?.due_date).toBe('2026-10-09')
  })

  it('sem vencimento no mês: o próximo', () => {
    expect(escolherOcorrenciaAtual([oc('2027-03-01')], '2026-10-09', 'monthly')?.due_date)
      .toBe('2027-03-01')
  })

  it('sem ocorrência: null', () => {
    expect(escolherOcorrenciaAtual([], '2026-10-09', 'monthly')).toBeNull()
  })

  it('mensal com paga e aberta duplicada no mês: devolve a paga, não a aberta antiga', () => {
    const lista = [oc('2026-12-01', true), oc('2026-12-22')]
    expect(escolherOcorrenciaAtual(lista, '2026-12-20', 'monthly', 22)?.due_date)
      .toBe('2026-12-01')
  })

  it('duas pagas no mês: prefere a que casa com o dia do vencimento atual', () => {
    const lista = [oc('2026-12-01', true), oc('2026-12-22', true), oc('2026-12-12')]
    expect(escolherOcorrenciaAtual(lista, '2026-12-20', 'monthly', 22)?.due_date)
      .toBe('2026-12-22')
  })

  it('duas pagas no mês sem casar o dia: devolve a paga mais recente', () => {
    const lista = [oc('2026-12-01', true), oc('2026-12-12', true), oc('2026-12-22')]
    expect(escolherOcorrenciaAtual(lista, '2026-12-20', 'monthly', 22)?.due_date)
      .toBe('2026-12-12')
  })

  it('trimestral, semestral, anual e única seguem a mesma regra de uma paga por mês', () => {
    for (const tipo of ['quarterly', 'semiannual', 'annual', 'once']) {
      const lista = [oc('2026-12-01', true), oc('2026-12-22')]
      expect(escolherOcorrenciaAtual(lista, '2026-12-20', tipo, 22)?.due_date).toBe('2026-12-01')
    }
  })

  it('dia 31 cai no último dia do mês curto e ainda casa com o vencimento', () => {
    const lista = [oc('2026-02-10', true), oc('2026-02-28', true)]
    expect(escolherOcorrenciaAtual(lista, '2026-02-15', 'monthly', 31)?.due_date)
      .toBe('2026-02-28')
  })
})
