import { agoraSaoPaulo, descreverQuando, instanteSaoPaulo, lerLembrete, proximaVez, textoDoLembrete, validarLembrete } from '../lembretes'

// Sexta-feira, 14h20.
const agora = { data: '2026-12-25', hora: '14:20' }
const ler = (t: string) => {
  const r = lerLembrete(t, agora)
  if ('erro' in r) return r.erro
  const l = r.lembrete
  return `${l.recorrencia}${l.dia === null ? '' : ':' + l.dia} ${l.data} ${l.hora} | ${l.texto}`
}

describe('lerLembrete', () => {
  it.each([
    ['amanhã 15h dentista', 'once 2026-12-26 15:00 | dentista'],
    ['dentista amanhã às 15h30', 'once 2026-12-26 15:30 | dentista'],
    ['amanhã dentista 15:30', 'once 2026-12-26 15:30 | dentista'],
    ['Amanhã, 15h, Dentista da Ana', 'once 2026-12-26 15:00 | Dentista da Ana'],
    ['sexta comprar presente', 'once 2027-01-01 09:00 | comprar presente'],
    ['sexta 18h comprar presente', 'once 2026-12-25 18:00 | comprar presente'],
    ['segunda-feira reunião', 'once 2026-12-28 09:00 | reunião'],
    ['na próxima terça às 3 da tarde ligar', 'once 2026-12-29 15:00 | ligar'],
    ['pagar a segunda parcela amanhã', 'once 2026-12-26 09:00 | pagar a segunda parcela'],
    ['segunda via do boleto amanhã 10h', 'once 2026-12-26 10:00 | segunda via do boleto'],
    ['todo dia 10 trocar o filtro', 'monthly:10 2027-01-10 09:00 | trocar o filtro'],
    ['todo dia 8h remédio', 'daily 2026-12-26 08:00 | remédio'],
    ['remédio todo dia às 20h', 'daily 2026-12-25 20:00 | remédio'],
    ['todo dia útil 8h ponto', 'weekdays 2026-12-28 08:00 | ponto'],
    ['de segunda a sexta 18h bater ponto', 'weekdays 2026-12-25 18:00 | bater ponto'],
    ['toda quarta 19h inglês', 'weekly:3 2026-12-30 19:00 | inglês'],
    ['todas as segundas lixo', 'weekly:1 2026-12-28 09:00 | lixo'],
    ['hoje 18h comprar pão', 'once 2026-12-25 18:00 | comprar pão'],
    ['18h comprar pão', 'once 2026-12-25 18:00 | comprar pão'],
    ['8h comprar pão', 'once 2026-12-26 08:00 | comprar pão'],
    ['em 30 min tirar o bolo', 'once 2026-12-25 14:50 | tirar o bolo'],
    ['tirar o bolo daqui a 30min', 'once 2026-12-25 14:50 | tirar o bolo'],
    ['daqui a 10 horas acordar', 'once 2026-12-26 00:20 | acordar'],
    ['em 2 semanas revisão', 'once 2027-01-08 09:00 | revisão'],
    ['depois de amanhã de manhã levar o carro', 'once 2026-12-27 09:00 | levar o carro'],
    ['amanhã à noite jogo', 'once 2026-12-26 20:00 | jogo'],
    ['10/01 aniversário', 'once 2027-01-10 09:00 | aniversário'],
    ['31/12/2026 às 20h ceia', 'once 2026-12-31 20:00 | ceia'],
    ['dia 5 pagar o aluguel', 'once 2027-01-05 09:00 | pagar o aluguel'],
    ['29/02 festa', 'once 2028-02-29 09:00 | festa'],
    ['de pagar a luz amanhã', 'once 2026-12-26 09:00 | pagar a luz'],
    ['consulta para amanhã', 'once 2026-12-26 09:00 | consulta'],
    ['estudar 2 horas amanhã', 'once 2026-12-26 09:00 | estudar 2 horas'],
    // Cada parte é lida uma vez: o segundo dia fica no texto.
    ['hoje 20h ligar sobre sexta', 'once 2026-12-25 20:00 | ligar sobre sexta'],
    ['comprar pão', 'quando'],
    ['', 'quando'],
    ['amanhã 15h', 'texto'],
    ['hoje comprar pão', 'horas'],
    ['hoje 10h comprar pão', 'passou'],
    ['31/02 nada', 'data'],
    ['01/01/2020 nada', 'passou'],
    ['remédio a cada 8h', 'intervalo'],
  ])('%s', (entrada, esperado) => expect(ler(entrada)).toBe(esperado))
})

describe('datas', () => {
  it('dia 31 cai no último dia do mês curto', () => {
    expect(proximaVez('monthly', 31, '09:00', { data: '2027-02-01', hora: '10:00' })).toBe('2027-02-28')
    expect(proximaVez('monthly', 31, '09:00', { data: '2027-02-28', hora: '09:00' })).toBe('2027-03-31')
  })
  it('converte São Paulo em instante e volta', () => {
    const i = instanteSaoPaulo({ data: '2026-12-25', hora: '23:30' })
    expect(i.toISOString()).toBe('2026-12-26T02:30:00.000Z')
    expect(agoraSaoPaulo(i)).toEqual({ data: '2026-12-25', hora: '23:30' })
    // Horário de verão antigo (−2).
    expect(instanteSaoPaulo({ data: '2018-12-25', hora: '12:00' }).toISOString()).toBe('2018-12-25T14:00:00.000Z')
  })
  it('descreve', () => {
    const d = (o: any) => descreverQuando({ recorrencia: 'once', dia: null, data: '2026-12-26', hora: '15:00', ...o }, '2026-12-25')
    expect(d({})).toBe('amanhã, 26/12 às 15:00')
    expect(d({ data: '2027-01-01' })).toBe('sexta, 01/01/2027 às 15:00')
    expect(d({ recorrencia: 'weekly', dia: 6 })).toBe('todo sábado às 15:00')
    expect(d({ recorrencia: 'weekly', dia: 2 })).toBe('toda terça às 15:00')
  })
  it('avisa só quando atrasou de verdade', () => {
    expect(textoDoLembrete('x', agora, 9, agora.data)).not.toContain('Atrasado')
    expect(textoDoLembrete('x', agora, 10, agora.data)).toContain('era para hoje, 25/12 às 14:20')
    // Recorrente também mostra o dia que falhou, não a repetição.
    const diario: any = { recorrencia: 'daily', dia: null, ...agora }
    expect(textoDoLembrete('x', diario, 10, agora.data)).toContain('era para hoje, 25/12')
  })
})

describe('validarLembrete', () => {
  const ok = { text: 'x', recurrence: 'once', date: '2026-12-25', time: '14:21' }
  it('aceita o futuro e recusa o resto', () => {
    expect(validarLembrete(ok, agora)).toHaveProperty('lembrete')
    for (const ruim of [
      { time: '14:20' }, { time: '24:00' }, { date: '2026-02-30' }, { date: undefined }, { text: ' ' },
      { recurrence: 'yearly' }, { recurrence: 'weekly', day: 7 }, { recurrence: 'monthly', day: 0 }, { recurrence: 'weekly' },
    ]) expect(validarLembrete({ ...ok, ...ruim }, agora)).toHaveProperty('erro')
  })
})
