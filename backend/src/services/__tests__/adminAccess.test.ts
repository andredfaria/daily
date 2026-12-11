import { ehNumeroAdmin, decidirAcessoAdmin, motivoParaNaoApagar, lerIdsDoLote, MAX_APAGAR_LOTE } from '../adminAccess'

describe('ehNumeroAdmin', () => {
  it('casa número igual', () => expect(ehNumeroAdmin('553591404064', '553591404064')).toBe(true))
  it('casa variante com o 9º dígito', () => expect(ehNumeroAdmin('5535991404064', '553591404064')).toBe(true))
  it('ignora formatação', () => expect(ehNumeroAdmin('+55 35 9140-4064', '553591404064')).toBe(true))
  it('recusa outro número', () => expect(ehNumeroAdmin('553591404065', '553591404064')).toBe(false))
  it('recusa quando a variável está vazia', () => {
    expect(ehNumeroAdmin('553591404064', undefined)).toBe(false)
    expect(ehNumeroAdmin('553591404064', '')).toBe(false)
  })
})

describe('decidirAcessoAdmin', () => {
  it('is_admin liga o acesso', () => expect(decidirAcessoAdmin({ is_admin: 1 })).toBe(true))
  it('is_admin 0 é recusado', () => expect(decidirAcessoAdmin({ is_admin: 0 })).toBe(false))
  it('número do admin sem is_admin não dá acesso em requisição', () => {
    // O número é editável sem verificação; só a coluna vale fora do login por OTP.
    const linha = { is_admin: 0, whatsapp_number: '5535991404064' }
    expect(ehNumeroAdmin(linha.whatsapp_number, '553591404064')).toBe(true)
    expect(decidirAcessoAdmin(linha)).toBe(false)
  })
  it('usuário inexistente é recusado', () => expect(decidirAcessoAdmin(null)).toBe(false))
})

describe('motivoParaNaoApagar', () => {
  it('libera usuário comum', () => expect(motivoParaNaoApagar({ id: 'b', is_admin: 0 }, 'a')).toBeNull())
  it('404 quando não existe', () => expect(motivoParaNaoApagar(null, 'a')?.status).toBe(404))
  it('recusa apagar a si mesmo', () => expect(motivoParaNaoApagar({ id: 'a', is_admin: 1 }, 'a')?.status).toBe(400))
  it('recusa apagar outro admin', () => expect(motivoParaNaoApagar({ id: 'b', is_admin: 1 }, 'a')?.status).toBe(400))
})

describe('lerIdsDoLote', () => {
  it('aceita lista de ids e tira repetidos e espaços', () =>
    expect(lerIdsDoLote({ ids: ['a', ' a ', 'b'] })).toEqual(['a', 'b']))
  it('descarta o que não é texto', () =>
    expect(lerIdsDoLote({ ids: ['a', 1, null, ''] })).toEqual(['a']))
  it('recusa corpo sem lista', () => {
    expect(lerIdsDoLote(undefined)).toBeNull()
    expect(lerIdsDoLote({ ids: 'a' })).toBeNull()
  })
  it('recusa lista vazia', () => expect(lerIdsDoLote({ ids: [] })).toBeNull())
  it('recusa lista acima do limite', () => {
    const ids = Array.from({ length: MAX_APAGAR_LOTE + 1 }, (_, i) => `id${i}`)
    expect(lerIdsDoLote({ ids })).toBeNull()
  })
})
