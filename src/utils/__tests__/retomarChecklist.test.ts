import { describe, it, expect } from 'vitest'
import { mensagemRetomada } from '../retomarChecklist'

describe('mensagemRetomada', () => {
  it('só retomar avisa do próximo horário', () => {
    const m = mensagemRetomada('Manhã', false, { sent: false, sendError: null })
    expect(m.tipo).toBe('success')
    expect(m.texto).toContain('horário de sempre')
  })

  it('retomar e enviar com sucesso fala da enquete de hoje', () => {
    const m = mensagemRetomada('Manhã', true, { sent: true, sendError: null })
    expect(m.tipo).toBe('success')
    expect(m.texto).toContain('enquete de hoje está no seu WhatsApp')
  })

  it('falha no envio vira aviso, mas confirma a retomada', () => {
    const m = mensagemRetomada('Manhã', true, { sent: false, sendError: 'timeout' })
    expect(m.tipo).toBe('warning')
    expect(m.texto).toContain('retomado')
    expect(m.texto).toContain('não foi enviada')
  })

  it('envio pedido sem enquete criada não promete o WhatsApp', () => {
    const m = mensagemRetomada('Manhã', true, { sent: false, sendError: null })
    expect(m.tipo).toBe('warning')
    expect(m.texto).not.toContain('está no seu WhatsApp')
    expect(m.texto).toContain('não foi enviada')
  })
})
