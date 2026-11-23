import crypto from 'crypto'
import { assinaturaValida } from '../webhookHmac'

// Exemplo da documentação do WAHA (docs/how-to/events, "HMAC authentication").
const CORPO_DOC = '{"event":"message","session":"default","engine":"WEBJS"}'
const CHAVE_DOC = 'my-secret-key'
const HMAC_DOC =
  '208f8a55dde9e05519e898b10b89bf0d0b3b0fdf11fdbf09b6b90476301b98d8097c462b2b17a6ce93b6b47a136cf2e78a33a63f6752c2c1631777076153fa89'

describe('assinaturaValida', () => {
  it('aceita o exemplo da documentação do WAHA (sha512 sobre o corpo cru)', () => {
    expect(assinaturaValida(Buffer.from(CORPO_DOC), HMAC_DOC, 'sha512', CHAVE_DOC)).toBe(true)
  })

  it('usa sha512 quando o WAHA não manda o cabeçalho de algoritmo', () => {
    expect(assinaturaValida(Buffer.from(CORPO_DOC), HMAC_DOC, undefined, CHAVE_DOC)).toBe(true)
  })

  it('aceita sha256 quando o cabeçalho pede', () => {
    const h = crypto.createHmac('sha256', CHAVE_DOC).update(CORPO_DOC).digest('hex')
    expect(assinaturaValida(Buffer.from(CORPO_DOC), h, 'SHA256', CHAVE_DOC)).toBe(true)
  })

  it('compara com o corpo cru, não com o JSON reserializado', () => {
    // Espaço a mais: o JSON.stringify do corpo parseado não teria esse espaço.
    const cru = '{"event": "message"}'
    const h = crypto.createHmac('sha512', CHAVE_DOC).update(cru).digest('hex')
    expect(assinaturaValida(Buffer.from(cru), h, 'sha512', CHAVE_DOC)).toBe(true)
    expect(assinaturaValida(Buffer.from(JSON.stringify(JSON.parse(cru))), h, 'sha512', CHAVE_DOC)).toBe(false)
  })

  it('recusa chave errada, corpo alterado, cabeçalho vazio e algoritmo desconhecido', () => {
    expect(assinaturaValida(Buffer.from(CORPO_DOC), HMAC_DOC, 'sha512', 'outra')).toBe(false)
    expect(assinaturaValida(Buffer.from(CORPO_DOC + ' '), HMAC_DOC, 'sha512', CHAVE_DOC)).toBe(false)
    expect(assinaturaValida(Buffer.from(CORPO_DOC), '', 'sha512', CHAVE_DOC)).toBe(false)
    expect(assinaturaValida(Buffer.from(CORPO_DOC), HMAC_DOC, 'md5', CHAVE_DOC)).toBe(false)
  })

  it('recusa quando não há corpo cru', () => {
    expect(assinaturaValida(undefined, HMAC_DOC, 'sha512', CHAVE_DOC)).toBe(false)
  })
})
