import { relogioSP } from '../datas'
import { lerLembrete, pareceLembrete, proximoDisparo, quandoPorExtenso, rotuloRepeticao, type LembreteLido } from '../lembreteTexto'

// Sábado, 26/12/2026, 10:20 em São Paulo.
const AGORA = new Date('2026-12-26T13:20:00Z')
const ler = (t: string) => lerLembrete(t, AGORA)
const resumo = (l: LembreteLido) => {
  if (!l.ok) return l.motivo
  const { data, hora } = relogioSP(l.quando)
  return `${l.texto} | ${data} ${hora}${l.repeticao.tipo === 'once' ? '' : ` | ${rotuloRepeticao(l.repeticao)}`}`
}

describe('lerLembrete', () => {
  it.each([
    // Dia e hora
    ['me lembra de pagar o condomínio amanhã às 9h', 'Pagar o condomínio | 2026-12-27 09:00'],
    ['Me lembre amanhã às 14h30 de ligar pro dentista', 'Ligar pro dentista | 2026-12-27 14:30'],
    ['comprar pão hoje 18h', 'Comprar pão | 2026-12-26 18:00'],
    ['reunião sexta 10:15', 'Reunião | 2027-01-01 10:15'],
    ['Lembrete: consulta depois de amanhã às 8 da manhã', 'Consulta | 2026-12-28 08:00'],
    ['tirar o lixo às 9 da noite', 'Tirar o lixo | 2026-12-26 21:00'],
    ['me lembra amanhã às 9 ligar pro João', 'Ligar pro João | 2026-12-27 09:00'],
    ['jantar com a Ana hoje às 7 e meia da noite', 'Jantar com a Ana | 2026-12-26 19:30'],
    ['almoço amanhã ao meio-dia', 'Almoço | 2026-12-27 12:00'],
    ['me lembra hoje à noite de separar os documentos', 'Separar os documentos | 2026-12-26 19:00'],
    ['me lembra de tomar café da manhã cedo amanhã', 'Tomar café da manhã | 2026-12-27 08:00'],
    // Só a hora: hoje, ou amanhã se já passou
    ['fechar a janela às 22h', 'Fechar a janela | 2026-12-26 22:00'],
    ['fechar a janela às 8h', 'Fechar a janela | 2026-12-27 08:00'],
    // Só o dia
    ['renovar a CNH dia 15', 'Renovar a CNH | 2027-01-15 09:00'],
    ['pagar o cartão no dia 28', 'Pagar o cartão | 2026-12-28 09:00'],
    ['aniversário da Bia 05/03', 'Aniversário da Bia | 2027-03-05 09:00'],
    ['aniversário do Rafa 3 de janeiro às 8h', 'Aniversário do Rafa | 2027-01-03 08:00'],
    ['vencimento do seguro 10/02/2028', 'Vencimento do seguro | 2028-02-10 09:00'],
    ['consulta dia 10 do mês que vem às 16h', 'Consulta | 2027-01-10 16:00'],
    ['cobrar o orçamento semana que vem', 'Cobrar o orçamento | 2027-01-02 09:00'],
    ['me lembra hoje de ligar pra mãe', 'Ligar pra mãe | 2026-12-26 11:20'],
    ['futebol sábado às 16h', 'Futebol | 2026-12-26 16:00'],
    ['futebol sábado às 9h', 'Futebol | 2027-01-02 09:00'],
    ['futebol sábado que vem às 16h', 'Futebol | 2027-01-02 16:00'],
    // Espera
    ['me lembra daqui a 20 minutos de tirar o bolo do forno', 'Tirar o bolo do forno | 2026-12-26 10:40'],
    ['me lembra em 2 horas de beber água', 'Beber água | 2026-12-26 12:20'],
    ['daqui a uma hora e meia ligar pro banco', 'Ligar pro banco | 2026-12-26 11:50'],
    ['daqui a 1h30 ligar pro banco', 'Ligar pro banco | 2026-12-26 11:50'],
    ['daqui a meia hora desligar o forno', 'Desligar o forno | 2026-12-26 10:50'],
    ['revisar o contrato em 3 dias às 10h', 'Revisar o contrato | 2026-12-29 10:00'],
    // Repetição
    ['tomar remédio todo dia às 8h', 'Tomar remédio | 2026-12-27 08:00 | todo dia'],
    ['tomar remédio todos os dias às 21h', 'Tomar remédio | 2026-12-26 21:00 | todo dia'],
    ['todo dia 5 às 10h pagar o aluguel', 'Pagar o aluguel | 2027-01-05 10:00 | todo dia 5'],
    ['todo mês dia 31 conferir a fatura', 'Conferir a fatura | 2026-12-31 09:00 | todo dia 31'],
    ['academia toda segunda, quarta e sexta às 6h30', 'Academia | 2026-12-28 06:30 | toda segunda, quarta e sexta'],
    ['regar as plantas todo sábado às 9h', 'Regar as plantas | 2027-01-02 09:00 | todo sábado'],
    ['bater ponto dias úteis às 8h', 'Bater ponto | 2026-12-28 08:00 | dias úteis'],
    ['bater ponto de segunda a sexta às 8h', 'Bater ponto | 2026-12-28 08:00 | dias úteis'],
    ['tomar vitamina todo dia às 8h a partir de segunda', 'Tomar vitamina | 2026-12-28 08:00 | todo dia'],
    // Número que não é hora nem dia
    ['pedir a segunda via do boleto amanhã', 'Pedir a segunda via do boleto | 2026-12-27 09:00'],
    ['pagar as 3 contas amanhã', 'Pagar as 3 contas | 2026-12-27 09:00'],
  ])('%s', (pedido, esperado) => expect(resumo(ler(pedido))).toBe(esperado))

  it('explica o que faltou', () => {
    expect(ler('me lembra de comprar pão')).toEqual({ ok: false, motivo: 'sem_quando', texto: 'Comprar pão' })
    expect(ler('me lembra amanhã às 9h')).toMatchObject({ ok: false, motivo: 'sem_texto' })
    expect(ler('ligar hoje às 8h')).toMatchObject({ ok: false, motivo: 'passado', texto: 'Ligar' })
    expect(ler('ligar 10/02/2020')).toMatchObject({ ok: false, motivo: 'passado' })
  })
})

describe('pareceLembrete', () => {
  it.each(['Me lembra de algo', 'me lembre amanhã', 'Oi, me lembra…', 'pode me lembrar', 'Lembrete: x', 'por favor me lembra'])('%s', (t) =>
    expect(pareceLembrete(t)).toBe(true))
  it.each(['lembra que te falei?', 'obrigado', 'você me lembrou disso', 'não me lembro', 'lembretes'])('não: %s', (t) =>
    expect(pareceLembrete(t)).toBe(false))
})

describe('repetição', () => {
  it('mensal no dia 31 cai no último dia dos meses curtos e volta ao 31', () => {
    const rep = { tipo: 'monthly', dia: 31 } as const
    const um = proximoDisparo(rep, '09:00', new Date('2027-01-31T12:00:00Z'))
    expect(relogioSP(um)).toEqual({ data: '2027-02-28', hora: '09:00' })
    expect(relogioSP(proximoDisparo(rep, '09:00', um)).data).toBe('2027-03-31')
  })
  it('semanal não repete no mesmo instante', () => {
    const quando = new Date('2026-12-28T11:00:00Z')
    expect(relogioSP(proximoDisparo({ tipo: 'weekly', dias: [1] }, '08:00', quando)).data).toBe('2027-01-04')
  })
  it('por extenso', () => {
    expect(quandoPorExtenso(new Date('2026-12-26T21:00:00Z'), AGORA)).toBe('hoje às 18:00')
    expect(quandoPorExtenso(new Date('2026-12-27T12:00:00Z'), AGORA)).toBe('amanhã às 09:00')
    expect(quandoPorExtenso(new Date('2027-01-01T13:00:00Z'), AGORA)).toBe('sexta, 01/01 às 10:00')
    expect(quandoPorExtenso(new Date('2028-02-10T12:00:00Z'), AGORA)).toBe('quinta, 10/02/2028 às 09:00')
  })
})
