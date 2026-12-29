import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { agruparPor, emParalelo } from '../concorrencia'
import { hojeSP } from '../datas'
import { limiteMensal, nivelAtingido, textoAlertaCota, contarRequisicao, drenarContagem } from '../cotaApi'
import { mensagemErroWaha, mensagemPublica, traduzirErroDeCorpo } from '../erroPublico'
import { esperaDaTentativa, podeReenviar, MAX_TENTATIVAS } from '../filaReenvio'
import { deveLogar, formatoJson, montarLinha, nivelMinimo, separarModulo } from '../logger'
import { deveAvisar, textoAviso, valorDaSessao } from '../wahaMonitor'

describe('emParalelo', () => {
  it('respeita o limite e devolve só quem falhou', async () => {
    let agora = 0
    let pico = 0
    const falhas = await emParalelo([1, 2, 3, 4, 5, 6], 2, async (n) => {
      pico = Math.max(pico, ++agora)
      await new Promise((ok) => setTimeout(ok, 5))
      agora--
      if (n === 3) throw new Error('três')
    })
    expect(pico).toBe(2)
    expect(falhas.map((f) => [f.item, f.erro.message])).toEqual([[3, 'três']])
  })

  it('lista vazia e limite inválido não travam', async () => {
    expect(await emParalelo([], 4, async () => {})).toEqual([])
    const vistos: number[] = []
    await emParalelo([1, 2], 0, async (n) => { vistos.push(n) })
    expect(vistos).toEqual([1, 2])
  })

  it('agrupa mantendo a ordem dentro do grupo', () => {
    expect(agruparPor(['a1', 'b1', 'a2'], (s) => s[0])).toEqual([['a1', 'a2'], ['b1']])
  })
})

describe('fila de reenvio', () => {
  it('espera cada vez mais e desiste', () => {
    expect([0, 1, 2, 3].map(esperaDaTentativa)).toEqual([5, 15, 45, 120])
    expect(esperaDaTentativa(MAX_TENTATIVAS)).toBeNull()
  })

  it('não insiste em número inexistente nem em resposta de comando', () => {
    expect(podeReenviar('weekly_summary', { code: 'ECONNREFUSED' })).toBe(true)
    expect(podeReenviar('weekly_summary', { name: 'WhatsAppNumberNotFoundError' })).toBe(false)
    expect(podeReenviar('command_reply', { code: 'ECONNREFUSED' })).toBe(false)
  })
})

describe('monitor da sessão', () => {
  it('só WORKING é conectado', () => {
    expect(valorDaSessao('WORKING')).toBe('conectado')
    expect(valorDaSessao('SCAN_QR_CODE')).toBe('desconectado')
    expect(valorDaSessao('INDISPONIVEL')).toBe('desconectado')
  })

  it('queda curta não vira aviso; volta avisa na hora', () => {
    expect(deveAvisar('desconectado', null, 2)).toBe(false)
    expect(deveAvisar('desconectado', null, 5)).toBe(true)
    expect(deveAvisar('desconectado', 'desconectado', 60)).toBe(false)
    expect(deveAvisar('conectado', 'desconectado', 0)).toBe(true)
    // Primeira verificação da vida, já conectada: nada a dizer.
    expect(deveAvisar('conectado', null, 99)).toBe(false)
  })

  it('aviso diz o status', () => {
    expect(textoAviso('desconectado', 'FAILED')).toContain('FAILED')
  })
})

describe('cota das APIs', () => {
  it('soma e zera ao drenar', () => {
    drenarContagem()
    contarRequisicao('coingecko')
    contarRequisicao('coingecko')
    expect(drenarContagem()).toEqual([{ provedor: 'coingecko', requisicoes: 2 }])
    expect(drenarContagem()).toEqual([])
  })

  it('limite conhecido só para token da brapi e chave demo do CoinGecko', () => {
    expect(limiteMensal('BRAPI_TOKEN', {})).toBe(1000)
    expect(limiteMensal('BRAPI_TOKEN_2', { BRAPI_COTA_MENSAL: '100' })).toBe(100)
    expect(limiteMensal('brapi_sem_token', {})).toBeNull()
    expect(limiteMensal('coingecko', {})).toBeNull()
    expect(limiteMensal('coingecko', { COINGECKO_API_KEY: 'x' })).toBe(10000)
  })

  it('nível mais alto alcançado', () => {
    expect(nivelAtingido(79, 100)).toBeNull()
    expect(nivelAtingido(80, 100)).toBe(80)
    expect(nivelAtingido(130, 100)).toBe(100)
    expect(nivelAtingido(130, null)).toBeNull()
  })

  it('texto traz o uso', () => {
    expect(textoAlertaCota('BRAPI_TOKEN', 12300, 15000, 80)).toContain('12.300 de 15.000')
  })
})

describe('erro público', () => {
  const env = process.env.NODE_ENV
  afterEach(() => { process.env.NODE_ENV = env })

  it('detalhe só em development declarado', () => {
    process.env.NODE_ENV = 'production'
    expect(mensagemPublica(new Error('connect 10.0.0.1'))).toBe('Erro interno do servidor')
    delete process.env.NODE_ENV
    expect(mensagemPublica(new Error('connect 10.0.0.1'))).toBe('Erro interno do servidor')
    process.env.NODE_ENV = 'development'
    expect(mensagemPublica(new Error('connect 10.0.0.1'))).toBe('connect 10.0.0.1')
  })

  it('erro do express.json vira 4xx com texto próprio', () => {
    expect(traduzirErroDeCorpo({ status: 413 })?.mensagem).toMatch(/grande demais/)
    expect(traduzirErroDeCorpo({ statusCode: 400 })).toEqual({ status: 400, mensagem: 'Requisição inválida' })
    expect(traduzirErroDeCorpo(new Error('x'))).toBeNull()
  })

  it('usa o texto do WAHA e esconde o do axios', () => {
    process.env.NODE_ENV = 'production'
    expect(mensagemErroWaha({ response: { data: { message: 'Session stopped' } } })).toBe('Session stopped')
    expect(mensagemErroWaha({ message: 'connect ECONNREFUSED 10.0.0.5:3000' })).not.toContain('10.0.0.5')
  })
})

describe('log estruturado', () => {
  it('separa o módulo do texto', () => {
    expect(separarModulo('[scheduler] tick 08h')).toEqual({ modulo: 'scheduler', msg: 'tick 08h' })
    expect(separarModulo('sem módulo')).toEqual({ msg: 'sem módulo' })
  })

  it('monta a linha com campos e pilha do erro', () => {
    const erro = new Error('quebrou')
    const linha = montarLinha('error', ['[bills] falha:', erro], { userId: 'u1' }, new Date('2026-12-26T12:00:00Z'))
    expect(linha).toMatchObject({ ts: '2026-12-26T12:00:00.000Z', nivel: 'error', modulo: 'bills', msg: 'falha: quebrou', userId: 'u1' })
    expect(linha.stack).toContain('quebrou')
  })

  it('JSON em produção, texto em dev, e o env manda', () => {
    expect(formatoJson({ NODE_ENV: 'production' })).toBe(true)
    expect(formatoJson({ NODE_ENV: 'development' })).toBe(false)
    expect(formatoJson({ NODE_ENV: 'production', LOG_FORMAT: 'texto' })).toBe(false)
  })

  it('nível mínimo corta o que está abaixo', () => {
    expect(nivelMinimo({})).toBe('info')
    expect(nivelMinimo({ LOG_LEVEL: 'ERROR' })).toBe('error')
    expect(deveLogar('info', 'warn')).toBe(false)
    expect(deveLogar('error', 'warn')).toBe(true)
  })
})

describe('dia de São Paulo', () => {
  it('às 22h30 do dia 31, o servidor em UTC ainda faz as contas no dia 31', () => {
    const d = hojeSP(new Date('2027-01-01T01:30:00Z'))
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours()]).toEqual([2026, 12, 31, 0])
  })

  // O banco roda em UTC: depois das 21h, CURDATE() já é amanhã.
  it('nenhuma consulta usa o dia do banco', () => {
    const raiz = join(__dirname, '../..')
    const comCurdate = (readdirSync(raiz, { recursive: true }) as string[])
      .filter((f) => f.endsWith('.ts') && !f.includes('__'))
      .filter((f) => /^(?!\s*\/\/).*\b(CURDATE|CURRENT_DATE)\b/m.test(readFileSync(join(raiz, f), 'utf8')))
    expect(comCurdate).toEqual([])
  })
})
