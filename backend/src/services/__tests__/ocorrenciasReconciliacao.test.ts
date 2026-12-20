import {
  datasNovasPermitidas,
  planejarReconciliacao,
  type OcorrenciaParaReconciliar,
} from '../occurrenceGenerator'

const oc = (id: string, due_date: string, paga = false): OcorrenciaParaReconciliar => ({
  id,
  due_date,
  paid_at: paga ? '2026-12-01T10:00:00.000Z' : null,
})

describe('datasNovasPermitidas', () => {
  it('mensal: não insere data cujo mês já tem ocorrência', () => {
    expect(datasNovasPermitidas(
      ['2026-12-22', '2027-01-22'],
      ['2026-12-22'],
      false,
    )).toEqual(['2027-01-22'])
  })

  it('mensal: uma ocorrência no mês já bloqueia outra data alvo no mesmo mês', () => {
    expect(datasNovasPermitidas(
      ['2026-12-22', '2026-12-23', '2027-01-22'],
      ['2026-12-01'],
      false,
    )).toEqual(['2027-01-22'])
  })

  it('mensal: também não duplica duas datas alvo do mesmo mês', () => {
    expect(datasNovasPermitidas(
      ['2026-12-22', '2026-12-29'],
      [],
      false,
    )).toEqual(['2026-12-22'])
  })

  it('semanal/quinzenal: permite várias datas no mesmo mês, sem repetir data exata', () => {
    expect(datasNovasPermitidas(
      ['2026-12-22', '2026-12-29', '2026-12-29'],
      ['2026-12-01'],
      true,
    )).toEqual(['2026-12-22', '2026-12-29'])
  })
})

describe('planejarReconciliacao', () => {
  it('mensal com paga e abertas duplicadas no mês: preserva a paga e remove as abertas', () => {
    const plano = planejarReconciliacao(
      [oc('p1', '2026-12-01', true), oc('o2', '2026-12-12'), oc('o3', '2026-12-22')],
      ['2026-12-22', '2027-01-22', '2027-02-22'],
      { recorrencia: 'monthly', hoje: '2026-12-20' },
    )
    expect(plano).toEqual({
      atualizar: [],
      remover: ['o2', 'o3'],
      inserir: ['2027-01-22', '2027-02-22'],
    })
  })

  it('mensal com aberta no mês e data alvo no mesmo mês: atualiza preservando o id', () => {
    const plano = planejarReconciliacao(
      [oc('o1', '2026-12-12')],
      ['2026-12-22', '2027-01-22'],
      { recorrencia: 'monthly', hoje: '2026-12-20' },
    )
    expect(plano).toEqual({
      atualizar: [{ id: 'o1', due_date: '2026-12-22' }],
      remover: [],
      inserir: ['2027-01-22'],
    })
  })

  it('mensal com várias abertas no mês: prefere a que já está na data alvo e remove as demais', () => {
    const plano = planejarReconciliacao(
      [oc('a', '2026-12-05'), oc('b', '2026-12-22'), oc('c', '2026-12-28')],
      ['2026-12-22', '2027-01-22'],
      { recorrencia: 'monthly', hoje: '2026-12-20' },
    )
    expect(plano.atualizar).toEqual([{ id: 'b', due_date: '2026-12-22' }])
    expect(plano.remover.sort()).toEqual(['a', 'c'])
    expect(plano.inserir).toEqual(['2027-01-22'])
  })

  it('mensal: aberta de mês anterior não é tocada', () => {
    const plano = planejarReconciliacao(
      [oc('antiga', '2026-11-22')],
      ['2026-12-22', '2027-01-22'],
      { recorrencia: 'monthly', hoje: '2026-12-20' },
    )
    expect(plano).toEqual({
      atualizar: [],
      remover: [],
      inserir: ['2026-12-22', '2027-01-22'],
    })
  })

  it('mensal: aberta futura fora do novo ciclo é removida', () => {
    const plano = planejarReconciliacao(
      [oc('atual', '2026-12-22'), oc('futura', '2027-03-22')],
      ['2026-12-22', '2027-01-22'],
      { recorrencia: 'monthly', hoje: '2026-12-20' },
    )
    expect(plano).toEqual({
      atualizar: [{ id: 'atual', due_date: '2026-12-22' }],
      remover: ['futura'],
      inserir: ['2027-01-22'],
    })
  })

  it('mês com paga futura não ganha ocorrência nova', () => {
    const plano = planejarReconciliacao(
      [oc('paga', '2027-01-22', true)],
      ['2026-12-22', '2027-01-22'],
      { recorrencia: 'monthly', hoje: '2026-12-20' },
    )
    expect(plano).toEqual({
      atualizar: [],
      remover: [],
      inserir: ['2026-12-22'],
    })
  })

  it('trimestral/semestral/anual seguem a regra de uma ocorrência por mês', () => {
    for (const recorrencia of ['quarterly', 'semiannual', 'annual', 'once']) {
      const plano = planejarReconciliacao(
        [oc('p', '2026-12-10', true), oc('o', '2026-12-20')],
        ['2026-12-20', '2027-03-20'],
        { recorrencia, hoje: '2026-12-20' },
      )
      expect(plano.remover).toEqual(['o'])
      expect(plano.inserir).toEqual(['2027-03-20'])
    }
  })

  it('semanal: preserva pagas (inclusive futuras) e atrasadas; apaga e recria as futuras em aberto', () => {
    const plano = planejarReconciliacao(
      [oc('atrasada', '2026-12-15'), oc('paga', '2026-12-22', true), oc('aberta', '2026-12-27')],
      ['2026-12-22', '2026-12-29'],
      { recorrencia: 'weekly', hoje: '2026-12-20' },
    )
    expect(plano).toEqual({
      atualizar: [],
      remover: ['aberta'],
      inserir: ['2026-12-29'],
    })
  })

  it('quinzenal: mantém várias por mês e recria as futuras em aberto', () => {
    const plano = planejarReconciliacao(
      [oc('paga', '2026-12-10', true), oc('aberta1', '2026-12-24'), oc('aberta2', '2027-01-07')],
      ['2026-12-24', '2027-01-07'],
      { recorrencia: 'biweekly', hoje: '2026-12-20' },
    )
    expect(plano).toEqual({
      atualizar: [],
      remover: ['aberta1', 'aberta2'],
      inserir: ['2026-12-24', '2027-01-07'],
    })
  })

  it('sem ocorrências: insere todas as datas alvo (uma por mês nas não semanais)', () => {
    const plano = planejarReconciliacao(
      [],
      ['2026-12-22', '2027-01-22'],
      { recorrencia: 'monthly', hoje: '2026-12-20' },
    )
    expect(plano).toEqual({
      atualizar: [],
      remover: [],
      inserir: ['2026-12-22', '2027-01-22'],
    })
  })
})
