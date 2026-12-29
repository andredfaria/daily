import { Ambiente, Usuario, iniciarAmbiente } from './ambiente'

let amb: Ambiente
let hoje: string
let ontem: string

beforeAll(async () => {
  amb = await iniciarAmbiente()
  process.env.ANTHROPIC_API_KEY = 'teste'
  process.env.ASSISTENTE_LIMITE_DIA = '6'
  const { formatDateSaoPaulo } = await import('../services/assetMath')
  const { somarDias } = await import('../services/datas')
  hoje = formatDateSaoPaulo(new Date())
  ontem = somarDias(hoje, -1)
})
afterAll(() => amb.encerrar())
beforeEach(() => {
  amb.claude.pedidos.length = 0
  amb.claude.respostas.length = 0
  amb.waha.arquivos.clear()
})

const ligado = () => amb.criarUsuario({ assistant_enabled: 1 })
const responder = (...acoes: object[]) => amb.claude.respostas.push({ dados: { acoes } })
const gasto = (descricao: string, valor: number | null, campos: object = {}) => ({ tipo: 'gasto', descricao, valor, categoria: null, data: null, ...campos })
const gastosDe = async (u: Usuario) =>
  (await amb.pool.query(
    `SELECT description, amount, category, source, DATE_FORMAT(spent_on, '%Y-%m-%d') AS dia FROM expenses WHERE user_id = ? ORDER BY amount`, [u.id]) as any)[0]

/** Manda sem esperar resposta e confere que nada saiu. */
async function semResposta(...envios: Array<[Usuario, string, Record<string, unknown>?]>): Promise<void> {
  const antes = amb.waha.enviadas.length
  await Promise.all(envios.map(([u, texto, extra]) => amb.mandarMensagem(u, texto, extra, 900)))
  expect(amb.waha.enviadas.slice(antes)).toEqual([])
}

const foto = (nome: string, legenda = '') => {
  amb.waha.arquivos.set(nome, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]))
  return [legenda, { hasMedia: true, media: { mimetype: 'image/jpeg', url: `http://localhost:3000/api/files/${nome}` } }] as const
}

describe('quem é atendido', () => {
  it('desligado, de quem só reagiu ou de status: nada sai e nada vai para a API', async () => {
    const [desligado, u] = await Promise.all([amb.criarUsuario(), ligado()])
    await semResposta(
      [desligado, 'gastei 45 no mercado'],
      [u, 'valeu! 👍'],
      [u, 'gastei 45 no mercado', { from: 'status@broadcast', participant: `${u.numero}@c.us` }],
      [u, '', { hasMedia: true, media: { mimetype: 'audio/ogg', url: `${amb.waha.url}/api/files/a.ogg` } }],
    )
    expect(amb.claude.pedidos).toEqual([])
    const [travas]: any = await amb.pool.query('SELECT 1 FROM message_claims WHERE user_id IN (?, ?)', [desligado.id, u.id])
    expect(travas).toHaveLength(0)
  })

  it('liga e desliga pelo app, e a ajuda acompanha', async () => {
    const u = await amb.criarUsuario()
    expect((await u.api.get('/users/me/assistente')).data).toEqual({ disponivel: true, ligado: false, usadas: 0, limite: 6 })
    expect(await amb.mandarMensagem(u, '/ajuda')).toContain('Ligue o Assistente em Configurações')
    expect((await u.api.put('/users/me/assistente', { ligado: 'sim' })).status).toBe(400)
    expect((await u.api.put('/users/me/assistente', { ligado: true })).data).toMatchObject({ ligado: true })
    expect(await amb.mandarMensagem(u, '/ajuda')).toContain('leio foto de cupom')
    expect(await amb.mandarMensagem(u, 'Oi!')).toContain('Escreva do seu jeito')
    expect(amb.claude.pedidos).toEqual([])
  })

  it('sem a chave no servidor, volta a ignorar', async () => {
    const u = await ligado()
    process.env.ANTHROPIC_API_KEY = ''
    try {
      expect((await u.api.get('/users/me/assistente')).data).toMatchObject({ disponivel: false })
      await semResposta([u, 'gastei 45 no mercado'])
    } finally {
      process.env.ANTHROPIC_API_KEY = 'teste'
    }
  })
})

describe('frase solta', () => {
  it('faz tudo o que foi pedido numa resposta só, e /desfazer volta tudo', async () => {
    const u = await ligado()
    await u.api.post('/bills', { name: 'Energia', amount: 987.65, is_fixed: false, recurrence_type: 'monthly', recurrence_day_of_month: 28, category: 'casa' })

    responder(
      gasto('mercado', 45.9, { categoria: 'Alimentação' }), gasto('café', 12, { data: ontem }), gasto('presente', null),
      { tipo: 'pagar_conta', conta: 'Energia', valor: 187.4 },
      { tipo: 'nota', texto: 'dia bom' },
      { tipo: 'nao_entendi' },
    )
    const texto = (await amb.mandarMensagem(u, 'gastei 45,90 no mercado, ontem 12 no café, comprei um presente, paguei a luz 187,40')).replace(/ /g, ' ')
    expect(texto).toContain('Anotei 2 gastos:* R$ 57,90')
    expect(texto).toContain('café — R$ 12,00, Restaurante (ontem)')
    expect(texto).toContain('Faltou o valor: *presente*')
    expect(texto).toContain('✅ Energia paga (R$ 187,40')
    expect(texto).toContain('O resto da mensagem eu não entendi.')
    expect(texto.match(/\/desfazer/g)).toHaveLength(1)
    expect(await gastosDe(u)).toMatchObject([
      { description: 'café', category: 'restaurante', source: 'whatsapp', dia: ontem },
      { description: 'mercado', category: 'alimentação', source: 'whatsapp', dia: hoje },
    ])

    // Vai o nome da conta, nunca o valor dela.
    const [pedido] = amb.claude.pedidos
    const entrada = JSON.parse(pedido.messages[0].content)
    expect(entrada).toMatchObject({ contas: ['Energia'], mensagem: expect.stringContaining('gastei 45,90') })
    expect(JSON.stringify(pedido)).not.toContain('987')
    expect(JSON.stringify(pedido)).not.toContain(u.numero)
    expect(pedido).toMatchObject({ model: 'claude-opus-5-6', fallbacks: 'default', output_config: { effort: 'low', format: { type: 'json_schema' } } })

    const desfeito = await amb.mandarMensagem(u, '/desfazer')
    expect(desfeito).toContain('Apaguei o gasto *mercado*')
    expect(desfeito).toContain('Apaguei o gasto *café*')
    expect(await gastosDe(u)).toHaveLength(0)
    const [[{ pagas, notas }]]: any = await amb.pool.query(
      `SELECT (SELECT COUNT(*) FROM bill_payments WHERE user_id = ?) AS pagas, (SELECT COUNT(*) FROM journal_entries WHERE user_id = ?) AS notas`, [u.id, u.id])
    expect({ pagas, notas }).toEqual({ pagas: 0, notas: 0 })
  })

  it('marca meta, cria lembrete e consulta', async () => {
    const u = await ligado()
    const { somarDias } = await import('../services/datas')
    const itens = [{ text: 'Academia' }, { text: 'Ler' }]
    const { data: checklist } = await u.api.post('/checklists', { name: 'Dia', send_time: 8, items: itens })
    await u.api.post('/checklists/send-now', { checklistId: checklist.id })
    await amb.pool.query(`INSERT INTO expenses (user_id, amount, description, category, spent_on, source) VALUES (?, 80, 'Uber', 'transporte', ?, 'app'), (?, 20, 'uber', 'transporte', ?, 'app')`,
      [u.id, hoje, u.id, hoje])
    responder(
      { tipo: 'consultar_gastos', categoria: null, termo: 'uber', de: `${hoje.slice(0, 7)}-01`, ate: hoje },
      { tipo: 'consultar_saldo', mes: null },
      { tipo: 'lembrete', texto: 'ligar pro dentista', data: somarDias(hoje, 3), hora: '15:00', repetir: 'nao', dias_da_semana: [], dia_do_mes: null },
      { tipo: 'marcar_meta', meta: 'academia' },
    )
    const texto = (await amb.mandarMensagem(u, 'quanto deu de uber e quanto sobra? me avisa do dentista')).replace(/ /g, ' ')
    expect(texto).toContain('R$ 100,00 em 2 lançamentos')
    expect(texto).toContain('Saldo de')
    expect(texto).toContain('às 15:00*:\nLigar pro dentista')
    expect(texto).toContain('✅ *Academia* marcado em _Dia_ (1/2)')
    expect(JSON.parse(amb.claude.pedidos[0].messages[0].content).metas_de_hoje).toEqual(['Academia', 'Ler'])
    expect((await u.api.get('/lembretes')).data.proximos).toHaveLength(1)

    expect(await amb.mandarMensagem(u, '/desfazer')).toMatch(/Desmarquei|desmarc/i)
    expect((await u.api.get('/lembretes')).data.proximos).toHaveLength(0)
  })

  it('"paguei" respondendo a um lembrete leva o nome da conta, e não o resto do aviso', async () => {
    const u = await ligado()
    await u.api.post('/bills', { name: 'Internet', amount: 99.9, recurrence_type: 'monthly', recurrence_day_of_month: 28 })
    responder({ tipo: 'pagar_conta', conta: 'Internet', valor: null })
    expect(await amb.mandarMensagem(u, 'paguei', { replyTo: { body: 'Conta: *Internet*\nValor: R$ 99,90\nPIX — CPF: 11122233344' } })).toContain('✅ Internet paga')
    expect(JSON.parse(amb.claude.pedidos[0].messages[0].content)).toMatchObject({ respondendo_sobre: 'Internet' })
    expect(JSON.stringify(amb.claude.pedidos[0])).not.toContain('11122233344')
  })

  it('só agradeceu: silêncio; não entendeu: exemplos', async () => {
    const u = await ligado()
    responder({ tipo: 'so_reagiu' })
    await semResposta([u, 'que app bom, viu'])
    responder({ tipo: 'nao_entendi' })
    expect(await amb.mandarMensagem(u, 'qual a capital da Austrália?')).toContain('Exemplos do que dá para pedir')
  })

  it('reentrega do WAHA não anota de novo', async () => {
    const u = await ligado()
    responder(gasto('pão', 8))
    responder(gasto('pão', 8))
    await amb.mandarMensagem(u, '8 pão', { id: 'mesma' })
    await semResposta([u, '8 pão', { id: 'mesma' }])
    expect(await gastosDe(u)).toHaveLength(1)
    expect(amb.claude.pedidos).toHaveLength(1)
  })
})

describe('foto de cupom', () => {
  const cupom = { comprovante: true, descricao: 'Mercado Bom Preço', categoria: 'Alimentação', data: null, total: 132.47 }

  it('lê, anota no dia da compra e diz o que anotou', async () => {
    const u = await ligado()
    amb.claude.respostas.push({ dados: { ...cupom, data: ontem } })
    const texto = (await amb.mandarMensagem(u, ...foto('cupom.jpeg', 'compras da semana'))).replace(/ /g, ' ')
    expect(texto).toContain('🧾 Li e anotei: *Mercado Bom Preço* — R$ 132,47 (ontem)')
    expect(await gastosDe(u)).toMatchObject([{ description: 'Mercado Bom Preço', category: 'alimentação', dia: ontem }])

    const [imagem, dados] = amb.claude.pedidos[0].messages[0].content
    expect(imagem).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64') } })
    expect(JSON.parse(dados.text)).toMatchObject({ legenda: 'compras da semana' })
  })

  it('sem comprovante, sem total ou sem arquivo: explica e não anota', async () => {
    const u = await ligado()
    amb.claude.respostas.push({ dados: { ...cupom, comprovante: false } }, { dados: { ...cupom, total: null } })
    expect(await amb.mandarMensagem(u, ...foto('praia.jpeg'))).toContain('Não vi um cupom')
    expect(await amb.mandarMensagem(u, ...foto('borrada.jpeg'))).toContain('não consegui ler o total')
    expect(await amb.mandarMensagem(u, '', { hasMedia: true, media: { mimetype: 'image/jpeg', url: `${amb.waha.url}/api/files/sumiu.jpeg` } })).toContain('Não consegui abrir a foto')
    expect(await gastosDe(u)).toHaveLength(0)
    expect((await u.api.get('/users/me/assistente')).data).toMatchObject({ usadas: 2 })
  })

  it('legenda com comando vale como comando, sem ler a foto', async () => {
    const u = await ligado()
    expect(await amb.mandarMensagem(u, ...foto('x.jpeg', '/gasto 45 mercado'))).toContain('Anotado: *mercado*')
    expect(amb.claude.pedidos).toEqual([])
  })
})

describe('limites e falhas', () => {
  it('API fora do ar ou resposta cortada: avisa, registra sem o texto e os comandos seguem', async () => {
    const u = await ligado()
    expect(await amb.mandarMensagem(u, 'segredo meu')).toContain('Não consegui ler sua mensagem agora')
    amb.claude.respostas.push({ dados: { acoes: [gasto('segredo', 45)] }, parada: 'refusal' })
    expect(await amb.mandarMensagem(u, 'segredo meu')).toContain('Não consegui ler sua mensagem agora')
    expect(await gastosDe(u)).toHaveLength(0)
    expect(await amb.mandarMensagem(u, '/gasto 45 mercado')).toContain('Anotado')

    const [log]: any = await amb.pool.query('SELECT * FROM activity_log WHERE user_id = ?', [u.id])
    expect(log.filter((l: any) => l.kind === 'comando' && l.ref === 'assistente')).toMatchObject([
      { status: 'falha', error: expect.stringContaining('HTTP 500') },
      { status: 'falha', error: expect.stringContaining('refusal') },
    ])
    expect(JSON.stringify(log)).not.toContain('segredo')
  })

  it('para no limite do dia, também com mensagens juntas', async () => {
    const u = await ligado()
    for (let i = 0; i < 10; i++) responder(gasto('bala', 1))
    const antes = amb.waha.enviadas.length
    await Promise.all(Array.from({ length: 10 }, () => amb.mandarMensagem(u, '1 bala')))
    for (let i = 0; i < 100 && amb.waha.enviadas.length < antes + 10; i++) await new Promise((ok) => setTimeout(ok, 30))
    const textos = amb.waha.enviadas.slice(antes).map((e) => e.texto)
    expect(textos.filter((t) => t?.includes('Cheguei ao limite de 6 mensagens'))).toHaveLength(4)
    expect(await gastosDe(u)).toHaveLength(6)
    expect(amb.claude.pedidos).toHaveLength(6)

    await amb.pool.query('UPDATE users SET assistant_day = ? WHERE id = ?', [ontem, u.id])
    expect((await u.api.get('/users/me/assistente')).data).toMatchObject({ usadas: 0 })
    expect(await amb.mandarMensagem(u, '1 bala')).toContain('Anotado')
  })
})
