import { nomeDaCopia } from '../checklistDuplicate'

describe('nomeDaCopia', () => {
  it('acrescenta " (cópia)" ao nome original', () => {
    expect(nomeDaCopia('Rotina da manhã', [])).toBe('Rotina da manhã (cópia)')
    expect(nomeDaCopia('Rotina da manhã', ['Rotina da manhã'])).toBe('Rotina da manhã (cópia)')
  })

  it('numera quando a cópia já existe', () => {
    const existentes = ['Rotina', 'Rotina (cópia)', 'rotina (CÓPIA 2)']
    expect(nomeDaCopia('Rotina', existentes)).toBe('Rotina (cópia 3)')
  })

  it('ignora caixa e espaços nas pontas ao comparar', () => {
    expect(nomeDaCopia('  Rotina  ', [' rotina (cópia) '])).toBe('Rotina (cópia 2)')
  })

  it('trunca para caber nos 100 caracteres do campo', () => {
    const nome = 'a'.repeat(120)
    expect(nomeDaCopia(nome, [])).toBe(`${'a'.repeat(92)} (cópia)`)
  })

  it('usa o nome padrão quando o original está vazio', () => {
    expect(nomeDaCopia('   ', [])).toBe('Checklist Diário (cópia)')
    expect(nomeDaCopia(null, [])).toBe('Checklist Diário (cópia)')
  })
})
