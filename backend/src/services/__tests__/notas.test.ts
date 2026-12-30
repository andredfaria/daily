import { MAX_NOTA, termoParaLike, textoNotas, validarNota } from '../notas'
import { argumentosDoComando, parseComando } from '../whatsappCommands'
import { eventoDeEnvio } from '../activityLog'

describe('notas', () => {
  it('/nota e /notas são comandos diferentes, e quebra de linha fica', () => {
    expect(parseComando('/nota oi')).toBe('nota')
    expect(parseComando('/notas')).toBe('notas')
    expect(argumentosDoComando('/nota linha 1\nlinha 2')).toBe('linha 1\nlinha 2')
  })

  it('valida vazio e tamanho', () => {
    expect(validarNota('  oi ')).toEqual({ texto: 'oi' })
    expect(validarNota('   ')).toHaveProperty('erro')
    expect(validarNota(undefined)).toHaveProperty('erro')
    expect(validarNota('x'.repeat(MAX_NOTA + 1))).toHaveProperty('erro')
  })

  it('busca não aceita curinga', () => {
    expect(termoParaLike(' 100% a_b\\ ')).toBe('%100\\% a\\_b\\\\%')
  })

  it('lista em horário de São Paulo e corta nota longa', () => {
    // 02h UTC do dia 25 ainda é 23h do dia 24 em São Paulo.
    const t = textoNotas([{ text: 'a'.repeat(300), created_at: new Date('2026-12-25T02:05:00Z') }])
    expect(t).toContain('*24/12 23:05*')
    expect(t).toContain('a'.repeat(200) + '…')
    expect(textoNotas([])).toContain('Nenhuma nota')
  })

  it('o conteúdo das notas não vai para o log de atividade', () => {
    const ev = eventoDeEnvio({ userId: 'u', tipo: 'resposta_comando', privado: true }, 'segredo', { id: '1' })
    expect(JSON.stringify(ev)).not.toContain('segredo')
  })
})
