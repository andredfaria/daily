import { dobrarLinha, gerarTokenAgenda, montarAgenda, tokenDoArquivo } from '../agendaIcs'

const base = { id: 'abc', nome: 'Luz, casa; praia', vencimento: '2026-12-31', valor: 187.4, estimado: true }

describe('agenda ICS', () => {
  it('evento de dia inteiro, com texto escapado e fim exclusivo', () => {
    const ics = montarAgenda([base], false, new Date('2026-12-25T10:00:00.123Z'))
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\n')
    expect(ics).toContain('SUMMARY:Vence: Luz\\, casa\\; praia\r\n')
    expect(ics).toContain('DTSTAMP:20261225T100000Z')
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(ics).not.toContain('187')
  })

  it('valor só quando pedido', () => {
    expect(montarAgenda([base], true).replace(/\r\n /g, '')).toContain('R$ 187\\,40 (estimado)')
  })

  it('dobra em 75 bytes sem partir acento', () => {
    const linha = 'SUMMARY:' + 'ç'.repeat(100)
    const dobrada = dobrarLinha(linha)
    for (const l of dobrada.split('\r\n')) expect(Buffer.byteLength(l)).toBeLessThanOrEqual(75)
    expect(dobrada.replace(/\r\n /g, '')).toBe(linha)
  })

  it('token só na forma certa', () => {
    const t = gerarTokenAgenda()
    expect(tokenDoArquivo(`${t}.ics`)).toBe(t)
    expect(tokenDoArquivo(t)).toBeNull()
    expect(tokenDoArquivo('rtn_x.ics')).toBeNull()
  })
})
