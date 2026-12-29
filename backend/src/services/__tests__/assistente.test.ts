import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import {
  caminhoDaMidia,
  contaCitada,
  ehReacao,
  ehSaudacao,
  entradaDaFoto,
  entradaDoTexto,
  gastoLido,
  lembreteDaAcao,
  lerMensagemLivre,
  mesLido,
  periodoLido,
  respostaDaFoto,
  respostaDoTexto,
  rotuloPeriodo,
  textoConsultaDeGastos,
  textoSaldo,
  textoSemValor,
  tipoDaImagem,
  valorLido,
} from '../assistente'
import { montarCategorias } from '../expenseCategories'
import { RODAPE_DESFAZER, ehGrupo, juntarRespostas, rotuloDia, textoAjuda, textoGastosAnotados } from '../whatsappCommands'

const HOJE = '2026-12-26'
const AGORA = new Date('2026-12-26T10:00:00-03:00')
const categorias = montarCategorias([
  { id: 'x1', base_key: null, name: 'Filhos', icon: 'child_care', hidden: 0 },
  { id: 'x2', base_key: 'lazer', name: null, icon: null, hidden: 1 },
] as any)

describe('o que o assistente atende', () => {
  it.each(['ok', 'Ok!', 'valeu', 'obrigado 🙏', 'Muito obrigada', '👍', 'kkkk', 'hahaha', 'sim', ''])('reação não vira pedido: %s', (t) => {
    expect(ehReacao(t)).toBe(true)
  })
  it.each(['ok, gastei 45', 'paguei a luz', '45 mercado', 'valeu, agora anota 12 de café', 'top burger 32'])('pedido não é reação: %s', (t) => {
    expect(ehReacao(t)).toBe(false)
  })

  it('cumprimento sozinho é saudação; com pedido junto, não', () => {
    expect(['oi', 'Oiii!', 'Bom dia', 'e aí?', 'como funciona?'].every(ehSaudacao)).toBe(true)
    expect(ehSaudacao('bom dia, gastei 45 no café')).toBe(false)
  })

  it('lê texto, com o que foi citado', () => {
    expect(lerMensagemLivre({ body: ' gastei 45 ' })).toEqual({ tipo: 'texto', texto: 'gastei 45', citado: null })
    expect(lerMensagemLivre({ body: 'paguei', replyTo: { body: 'Conta: *Luz*' } })).toEqual({ tipo: 'texto', texto: 'paguei', citado: 'Conta: *Luz*' })
  })

  it('lê foto, com e sem o arquivo', () => {
    const media = { mimetype: 'image/jpeg', url: 'http://localhost:3000/api/files/default/a.jpeg' }
    expect(lerMensagemLivre({ hasMedia: true, media, body: 'mercado' })).toEqual({ tipo: 'foto', caminho: '/api/files/default/a.jpeg', legenda: 'mercado' })
    expect(lerMensagemLivre({ hasMedia: true, media: { mimetype: 'image/png', url: null } })).toEqual({ tipo: 'foto', caminho: null, legenda: '' })
    expect(lerMensagemLivre({ hasMedia: true, _data: { Message: { imageMessage: {} } } })).toMatchObject({ tipo: 'foto', caminho: null })
  })

  it('figurinha, áudio e documento ficam sem resposta', () => {
    for (const mimetype of ['image/webp', 'audio/ogg; codecs=opus', 'application/pdf', 'video/mp4']) {
      expect(lerMensagemLivre({ hasMedia: true, media: { mimetype, url: 'http://localhost/api/files/a' }, body: 'texto' })).toBeNull()
    }
  })

  it('só a conversa direta conta: grupo, status e canal não', () => {
    expect(['1203@g.us', 'status@broadcast', '123@newsletter'].every((from) => ehGrupo({ from }))).toBe(true)
    expect(ehGrupo({ from: '5511980000001@c.us' })).toBe(false)
    expect(ehGrupo({ from: '51810291171433@lid' })).toBe(false)
  })
})

describe('foto recebida', () => {
  it('do endereço do WAHA só vale o caminho dos arquivos', () => {
    expect(caminhoDaMidia('http://localhost:3000/api/files/default/true_1.jpeg')).toBe('/api/files/default/true_1.jpeg')
    expect(caminhoDaMidia('/api/files/a.jpeg')).toBe('/api/files/a.jpeg')
    expect(caminhoDaMidia('http://169.254.169.254/latest/meta-data')).toBeNull()
    expect(caminhoDaMidia('http://localhost:3000/api/files/../sessions/default')).toBeNull()
    expect(caminhoDaMidia('http://localhost:3000/api/files/%2e%2e/sessions')).toBeNull()
    expect(caminhoDaMidia(null)).toBeNull()
  })

  it('confere o formato pelos bytes', () => {
    expect(tipoDaImagem(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0]))).toBe('image/jpeg')
    expect(tipoDaImagem(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('image/png')
    expect(tipoDaImagem(Buffer.from('<html>erro</html>'))).toBeNull()
    expect(tipoDaImagem(Buffer.alloc(0))).toBeNull()
  })
})

describe('conta citada', () => {
  const lembrete = (nome: string) => `📅 *Lembrete de Vencimento — Rotina*\n\nConta: *${nome}*\nValor: R$ 120,00\n\n💳 *Pagamento:*\nPIX — CPF: 123\nFavorecido: Internet Ltda`

  it('sai da linha do lembrete, mesmo com outro nome no texto', () => {
    expect(contaCitada(lembrete('Luz de Rafa'), ['Luz', 'Luz de Rafa', 'Internet'])).toBe('Luz de Rafa')
  })
  it('fora do lembrete, só quando fala de uma', () => {
    expect(contaCitada('A *Energia* é variável, mande o valor', ['Energia', 'Água'])).toBe('Energia')
    expect(contaCitada('• Luz da praia — R$ 90,00', ['Luz', 'Luz da praia'])).toBe('Luz da praia')
    expect(contaCitada('• Luz\n• Água', ['Luz', 'Água'])).toBeNull()
    expect(contaCitada(null, ['Luz'])).toBeNull()
  })
})

describe('o que vai para a API', () => {
  it('leva nomes, dia da semana e a conta citada; categoria oculta fica de fora', () => {
    const e = JSON.parse(entradaDoTexto({ texto: 'paguei', agora: AGORA, categorias, contas: ['Luz', 'Luz'], metas: ['Academia'], citada: 'Luz' }))
    expect(e).toMatchObject({ agora: '2026-12-26 sábado 10:00', contas: ['Luz'], metas_de_hoje: ['Academia'], respondendo_sobre: 'Luz', mensagem: 'paguei' })
    expect(e.calendario).toHaveLength(15)
    expect(e.calendario[0]).toBe('2026-12-19 sábado')
    expect(e.calendario[8]).toBe('2026-12-27 domingo')
    expect(e.categorias).toContain('Filhos')
    expect(e.categorias).not.toContain('Lazer')
  })

  it('a foto vai com a legenda, ou null', () => {
    expect(JSON.parse(entradaDaFoto({ legenda: '', hoje: HOJE, categorias }))).toMatchObject({ hoje: '2026-12-26 sábado', legenda: null })
  })

  // Limites da API para formato fixo: nada opcional e no máximo 16 campos com null.
  it.each([['texto', respostaDoTexto], ['foto', respostaDaFoto]])('o formato de %s cabe nos limites', (_, esquema) => {
    const schema: any = betaZodOutputFormat(esquema as any).schema
    let anulaveis = 0
    const visitar = (no: any): void => {
      if (!no || typeof no !== 'object') return
      if (no.properties) expect([...(no.required ?? [])].sort()).toEqual(Object.keys(no.properties).sort())
      if (Array.isArray(no.type) || no.anyOf) anulaveis++
      Object.values(no).forEach(visitar)
    }
    visitar(schema)
    expect(anulaveis).toBeLessThanOrEqual(16)
  })
})

describe('conferência do que voltou', () => {
  const gasto = (campos: object) => gastoLido({ valor: 45.904, descricao: 'mercado', categoria: null, data: null, ...campos }, categorias, HOJE)

  it('gasto: arredonda, deduz a categoria e usa hoje', () => {
    expect(gasto({})).toEqual({ valor: 45.9, descricao: 'mercado', categoria: 'alimentação', data: HOJE })
    expect(gasto({ categoria: 'filhos', data: '2026-12-24' })).toMatchObject({ categoria: 'x1', data: '2026-12-24' })
    expect(gasto({ descricao: '  pão \n de  queijo ' })).toMatchObject({ descricao: 'pão de queijo' })
    expect(gasto({ descricao: '' })).toMatchObject({ descricao: 'Sem descrição', categoria: 'outro' })
  })
  it('gasto: categoria oculta ou inventada volta para a dedução', () => {
    expect(gasto({ descricao: 'cinema', categoria: 'Lazer' })).toMatchObject({ categoria: 'outro' })
    expect(gasto({ categoria: 'Inventada' })).toMatchObject({ categoria: 'alimentação' })
  })
  it('gasto: data futura, velha ou inválida vira hoje', () => {
    for (const data of ['2026-12-27', '2025-12-20', '2026-02-30', '24/12']) expect(gasto({ data })).toMatchObject({ data: HOJE })
    expect(gasto({ data: '2025-12-28' })).toMatchObject({ data: '2025-12-28' })
  })
  it('sem valor que sirva não há gasto', () => {
    for (const valor of [null, 0, -5, 0.001, 1e9, NaN]) expect(gasto({ valor })).toBeNull()
    expect(valorLido(187.4)).toBe(187.4)
  })

  const lembrete = (campos: object) => lembreteDaAcao({
    tipo: 'lembrete', texto: 'ligar pro dentista', data: null, hora: null, repetir: 'nao', dias_da_semana: [], dia_do_mes: null, ...campos,
  }, AGORA)

  it('lembrete: dia e hora, e 9h quando não há hora', () => {
    expect(lembrete({ data: '2026-12-28', hora: '15:30' })).toMatchObject({ ok: true, texto: 'Ligar pro dentista', quando: new Date('2026-12-28T15:30:00-03:00') })
    expect(lembrete({ data: '2026-12-28', hora: '25:00' })).toMatchObject({ ok: true, quando: new Date('2026-12-28T09:00:00-03:00') })
    expect(lembrete({ hora: '08:00' })).toMatchObject({ ok: true, quando: new Date('2026-12-27T08:00:00-03:00') })
  })
  it('lembrete: repetição por semana e por mês', () => {
    expect(lembrete({ repetir: 'semana', dias_da_semana: ['quinta', 'segunda', 'segunda'], hora: '08:00' }))
      .toMatchObject({ ok: true, repeticao: { tipo: 'weekly', dias: [1, 4] }, quando: new Date('2026-12-28T08:00:00-03:00') })
    expect(lembrete({ repetir: 'mes', dia_do_mes: 5 })).toMatchObject({ ok: true, repeticao: { tipo: 'monthly', dia: 5 }, quando: new Date('2027-01-05T09:00:00-03:00') })
    expect(lembrete({ repetir: 'mes', dia_do_mes: 40 })).toMatchObject({ ok: false, motivo: 'sem_quando' })
  })
  it('lembrete: sem quando ou no passado, avisa', () => {
    expect(lembrete({})).toMatchObject({ ok: false, motivo: 'sem_quando' })
    expect(lembrete({ data: '2026-12-26', hora: '08:00' })).toMatchObject({ ok: false, motivo: 'passado' })
  })

  it('período: corta no dia de hoje e em um ano; o que não serve vira o mês', () => {
    expect(periodoLido('2026-12-01', '2026-12-31', HOJE)).toEqual({ de: '2026-12-01', ate: HOJE })
    expect(periodoLido('2026-11-01', '2026-11-30', HOJE)).toEqual({ de: '2026-11-01', ate: '2026-11-30' })
    expect(periodoLido('ontem', '', HOJE)).toEqual({ de: '2026-12-01', ate: HOJE })
    expect(periodoLido('2026-12-20', '2026-12-10', HOJE)).toEqual({ de: '2026-12-01', ate: '2026-12-10' })
    expect(periodoLido('2020-01-01', HOJE, HOJE)).toEqual({ de: '2025-12-26', ate: HOJE })
    expect([mesLido('2026-11', HOJE), mesLido('2026-13', HOJE), mesLido(null, HOJE)]).toEqual(['2026-11', '2026-12', '2026-12'])
  })
})

describe('respostas', () => {
  // toLocaleString separa "R$" do número com espaço que não quebra.
  const limpo = (s: string) => s.replace(/ /g, ' ')

  it('período por extenso', () => {
    const r = (de: string, ate: string) => rotuloPeriodo(de, ate, HOJE)
    expect(r(HOJE, HOJE)).toBe('hoje')
    expect(r('2026-12-25', '2026-12-25')).toBe('ontem')
    expect(r('2026-12-20', '2026-12-20')).toBe('em 20/12')
    expect(r('2026-12-01', HOJE)).toBe('em dezembro')
    expect(r('2026-11-01', '2026-11-30')).toBe('em novembro')
    expect(r('2025-12-01', '2025-12-31')).toBe('em dezembro de 2025')
    expect(r('2026-11-20', '2026-12-02')).toBe('de 20/11 a 02/12')
    expect(r('2025-12-27', HOJE)).toBe('de 27/12/2025 a 26/12')
  })

  it('dia do gasto: ontem, e o ano quando é de outro', () => {
    expect(rotuloDia('2026-12-25', HOJE)).toBe('ontem')
    expect(rotuloDia('2026-12-20', HOJE)).toBe('20/12')
    expect(rotuloDia('2025-12-28', HOJE)).toBe('28/12/2025')
    expect(rotuloDia('2027-01-02', HOJE)).toBe('02/01')
  })

  it('um gasto, vários gastos e o convite ao /desfazer uma vez só', () => {
    const um = textoGastosAnotados([{ descricao: 'mercado', valor: 45, categoria: 'Alimentação' }], ['Gastos do mês: R$ 45,00'])
    expect(limpo(um)).toBe('💸 Anotado: *mercado* — R$ 45,00\n\nGastos do mês: R$ 45,00\n\n_Errou? Mande /desfazer_')
    const dois = textoGastosAnotados([
      { descricao: 'mercado', valor: 45, categoria: 'Alimentação' },
      { descricao: 'café', valor: 12.5, categoria: 'Restaurante', dia: 'ontem' },
    ], ['Gastos do mês: R$ 57,50'])
    expect(limpo(dois)).toBe('💸 *Anotei 2 gastos:* R$ 57,50\n• mercado — R$ 45,00, Alimentação\n• café — R$ 12,50, Restaurante (ontem)\n\nGastos do mês: R$ 57,50\n\n_Errou? Mande /desfazer_')

    const juntas = juntarRespostas([um, '✅ Luz paga', dois], true)
    expect(juntas.split(RODAPE_DESFAZER)).toHaveLength(2)
    expect(juntas.endsWith(RODAPE_DESFAZER)).toBe(true)
    expect(juntarRespostas(['só consulta'], false)).toBe('só consulta')
  })

  it('gasto sem valor pede de novo com exemplo', () => {
    expect(textoSemValor(['uber', 'almoço'])).toBe('Faltou o valor: *uber*, *almoço*. Mande de novo com quanto foi, ex.: 45 uber')
    expect(textoSemValor([''])).toBe('Faltou o valor do gasto. Mande de novo com quanto foi, ex.: 45 mercado')
  })

  const achados = [
    { descricao: 'Uber', valor: 20, categoria: 'Transporte', data: '2026-12-25' },
    { descricao: 'Mercado', valor: 100.1, categoria: 'Alimentação', data: '2026-12-10' },
    { descricao: 'Feira', valor: 30.2, categoria: 'Alimentação', data: '2026-12-12' },
  ]
  it('consulta do mês mostra categorias e limite; com filtro, os lançamentos', () => {
    expect(limpo(textoConsultaDeGastos(achados, null, 'em dezembro', HOJE, 200))).toBe(
      '🔎 *Gastos em dezembro*\nR$ 150,30 em 3 lançamentos\nRestam R$ 49,70 do limite de R$ 200,00\n\n• Alimentação: R$ 130,30\n• Transporte: R$ 20,00')
    expect(limpo(textoConsultaDeGastos(achados, null, 'em dezembro', HOJE, 100))).toContain('🔴 R$ 50,30 acima do limite')
    expect(limpo(textoConsultaDeGastos([achados[0]], 'uber', 'em dezembro', HOJE, null))).toBe(
      '🔎 *Gastos com uber em dezembro*\nR$ 20,00 em 1 lançamento\n\n• Uber — R$ 20,00 (ontem)')
    expect(textoConsultaDeGastos([], 'uber', 'hoje', HOJE, null)).toBe('🔎 *Gastos com uber hoje*\nNenhum gasto anotado.')
  })
  it('consulta longa resume o que passa de seis linhas', () => {
    const muitos = Array.from({ length: 8 }, (_, i) => ({ descricao: `g${i}`, valor: i + 1, categoria: `c${i}`, data: HOJE }))
    expect(limpo(textoConsultaDeGastos(muitos, null, 'hoje', HOJE, null))).toContain('• Mais 2: R$ 3,00')
    expect(textoConsultaDeGastos(muitos, 'g', 'hoje', HOJE, null).match(/•/g)).toHaveLength(6)
  })

  it('saldo negativo e mês sem receita', () => {
    const saldo = { mes: '2026-12', receitas: { total: 0, recebido: 0, itens: [] }, contas: { total: 300, pago: 100, aberto: 200 }, gastos: 50, guardado: 0, saldo: -350 }
    const t = limpo(textoSaldo(saldo as any, HOJE))
    expect(t).toContain('*Saldo de dezembro:* −R$ 350,00')
    expect(t).toContain('Contas: R$ 300,00 (R$ 200,00 em aberto)')
    expect(t).toContain('Nenhuma receita anotada')
  })

  it('a ajuda só fala do assistente onde ele existe', () => {
    expect(textoAjuda()).not.toContain('cupom')
    expect(textoAjuda(false, true)).toContain('leio foto de cupom')
    expect(textoAjuda(false, false)).toContain('Ligue o Assistente em Configurações')
  })
})
