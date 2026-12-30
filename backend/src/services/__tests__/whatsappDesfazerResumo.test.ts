import { blocoFimDeSemanaAtual, pertoDoLimite, situacaoDoLimite, ultimoDiaDoMes } from '../orcamentoGastos'
import {
  idCurtoDaMensagem,
  linhasDoMes,
  parseComando,
  reacaoDePagamento,
  textoAjuda,
  textoGastosAnotados,
  textoResumo,
} from '../whatsappCommands'

describe('comandos novos', () => {
  it('são reconhecidos e aparecem na ajuda', () => {
    expect(parseComando('/desfazer')).toBe('desfazer')
    expect(parseComando('/Resumo')).toBe('resumo')
    expect(textoAjuda()).toContain('/desfazer')
    expect(textoAjuda()).toContain('/resumo')
  })
})

describe('situacaoDoLimite', () => {
  it('divide o que resta pelos dias até o fim do mês, contando hoje', () => {
    expect(situacaoDoLimite(1240, 2000, '2026-12-20')).toEqual({
      limite: 2000, restante: 760, diasRestantes: 12, porDia: 63.33,
    })
  })

  it('último dia do mês e fevereiro bissexto', () => {
    expect(situacaoDoLimite(0, 100, '2026-12-31').diasRestantes).toBe(1)
    expect(ultimoDiaDoMes('2028-02-10')).toBe('2028-02-29')
  })

  it('estourado não promete valor por dia', () => {
    expect(situacaoDoLimite(2100.1, 2000, '2026-12-20')).toMatchObject({ restante: -100.1, porDia: 0 })
  })
})

describe('pertoDoLimite', () => {
  it('vale de 80% a 100%; acima é o alerta de estouro', () => {
    expect(pertoDoLimite(799.99, 1000)).toBe(false)
    expect(pertoDoLimite(800, 1000)).toBe(true)
    expect(pertoDoLimite(1000, 1000)).toBe(true)
    expect(pertoDoLimite(1000.01, 1000)).toBe(false)
    expect(pertoDoLimite(0, 0)).toBe(false)
  })
})

describe('blocoFimDeSemanaAtual', () => {
  // 2026-12-25 é sexta.
  it('quinta a domingo: em andamento até domingo, depois é o último', () => {
    const bloco = { inicio: '2026-12-24', fim: '2026-12-27' }
    expect(blocoFimDeSemanaAtual('2026-12-25', 4, 0)).toEqual({ ...bloco, emAndamento: true })
    expect(blocoFimDeSemanaAtual('2026-12-27', 4, 0)).toEqual({ ...bloco, emAndamento: true })
    expect(blocoFimDeSemanaAtual('2026-12-28', 4, 0)).toEqual({ ...bloco, emAndamento: false })
  })

  it('bloco que vira a semana e bloco de um dia', () => {
    expect(blocoFimDeSemanaAtual('2026-12-28', 5, 1)).toEqual({ inicio: '2026-12-25', fim: '2026-12-28', emAndamento: true })
    expect(blocoFimDeSemanaAtual('2026-12-25', 6, 6)).toEqual({ inicio: '2026-12-19', fim: '2026-12-19', emAndamento: false })
  })
})

describe('linhasDoMes', () => {
  it('sem limite mostra só o total', () => {
    expect(linhasDoMes(312.4, null)).toBe('Gastos do mês: R$ 312,40')
  })

  it('com limite, estourado, zerado e no último dia', () => {
    const texto = (total: number, dia: string) => linhasDoMes(total, situacaoDoLimite(total, 2000, dia))
    expect(texto(1240, '2026-12-20')).toBe(
      'Gastos do mês: R$ 1.240,00 de R$ 2.000,00\nRestam R$ 760,00 (R$ 63,33 por dia até o fim do mês)',
    )
    expect(texto(2100, '2026-12-20')).toContain('Passou R$ 100,00 do limite')
    expect(texto(2000, '2026-12-20')).toContain('O limite do mês acabou')
    expect(texto(1900, '2026-12-31')).toContain('Restam R$ 100,00 para hoje')
  })

  it('entra na resposta do /gasto', () => {
    const t = textoGastosAnotados([{ valor: 45, descricao: 'mercado', categoria: 'Alimentação' }], [linhasDoMes(1240, situacaoDoLimite(1240, 2000, '2026-12-20'))])
    expect(t).toContain('Restam R$ 760,00')
  })
})

describe('textoResumo', () => {
  const base = { hoje: 45, mes: 1240, situacao: null }
  const bloco = { inicio: '2026-12-24', fim: '2026-12-27' }

  it('com meta, sem meta e estourado', () => {
    expect(textoResumo({ ...base, fimDeSemana: { ...bloco, emAndamento: true, total: 120, meta: 300 } })).toContain(
      'Fim de semana (24/12 a 27/12): R$ 120,00 de R$ 300,00\n',
    )
    expect(textoResumo({ ...base, fimDeSemana: { ...bloco, emAndamento: false, total: 120, meta: null } })).toContain(
      'Último fim de semana (24/12 a 27/12): R$ 120,00\n',
    )
    expect(textoResumo({ ...base, fimDeSemana: { ...bloco, emAndamento: true, total: 301, meta: 300 } })).toContain('⚠️')
  })
})

describe('reação no lembrete', () => {
  it('👍 em qualquer tom e ✅ valem; o resto não', () => {
    for (const e of ['👍', '👍🏽', '👍🏿', '✅', '✅\u{FE0F}']) expect(reacaoDePagamento(e)).toBe(true)
    for (const e of ['', '❤️', '👎', '👍👍', null, undefined, 1]) expect(reacaoDePagamento(e)).toBe(false)
  })

  it('id curto é o mesmo para telefone e LID, e recusa curinga', () => {
    expect(idCurtoDaMensagem('true_5511999990000@c.us_3EB0AB12CD')).toBe('3EB0AB12CD')
    expect(idCurtoDaMensagem('true_123@lid_3EB0AB12CD')).toBe('3EB0AB12CD')
    expect(idCurtoDaMensagem('3EB0AB12CD')).toBe('3EB0AB12CD')
    expect(idCurtoDaMensagem('true_1@lid_%')).toBeNull()
    expect(idCurtoDaMensagem('')).toBeNull()
    expect(idCurtoDaMensagem({ a: 1 })).toBeNull()
  })
})
