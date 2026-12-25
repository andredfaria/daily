import { textoLembreteChecklist, validarHoraLembrete } from '../checklistReminderTexto'

describe('textoLembreteChecklist', () => {
  it('lista só o que falta', () => {
    expect(textoLembreteChecklist('Noite', ['Ler', 'Água', 'Treino'], ['Treino'])).toBe(
      '🌙 *Noite*: faltam 2 de 3\n\n◻️ Ler\n◻️ Água\n\nJá fez? Responda /marcar Ler',
    )
    expect(textoLembreteChecklist('Noite', ['Ler', 'Água'], ['Ler'])).toContain('falta 1 de 2')
  })

  it('tudo marcado ou dia vazio não gera mensagem', () => {
    expect(textoLembreteChecklist('Noite', ['Ler'], ['Ler'])).toBeNull()
    expect(textoLembreteChecklist('Noite', [], [])).toBeNull()
  })
})

describe('validarHoraLembrete', () => {
  it('vazio desliga', () => {
    expect(validarHoraLembrete(null, 9)).toEqual({ hora: null })
    expect(validarHoraLembrete(undefined, 9)).toEqual({ hora: null })
  })

  it('só aceita hora depois do envio', () => {
    expect(validarHoraLembrete(21, 9)).toEqual({ hora: 21 })
    expect(validarHoraLembrete(9, 9)).toHaveProperty('erro')
    expect(validarHoraLembrete(8, 9)).toHaveProperty('erro')
    expect(validarHoraLembrete(24, 9)).toHaveProperty('erro')
    expect(validarHoraLembrete(21.5, 9)).toHaveProperty('erro')
    expect(validarHoraLembrete('21', 9)).toHaveProperty('erro')
  })
})
