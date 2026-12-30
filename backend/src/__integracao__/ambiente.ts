/**
 * Ambiente dos testes de integração: um banco MySQL criado na hora e um servidor
 * em localhost no lugar do WAHA, da brapi e da API do Claude, com as migrations
 * e as rotas de verdade.
 *
 * Só lê TEST_DB_*. As DB_* são ignoradas de propósito: o .env de
 * desenvolvimento pode apontar para o banco de produção, e estes testes criam e
 * apagam dados. Como rodar: ver o README de docs/testes-integracao.md.
 */
import axios, { AxiosInstance } from 'axios'
import { randomBytes } from 'crypto'
import { readFileSync } from 'fs'
import http from 'http'
import type { AddressInfo } from 'net'
import mysql from 'mysql2/promise'
import path from 'path'

const SCHEMA_INICIAL = ['001_create_schema.sql', '002_add_auth.sql', '002_add_notification_time.sql']

export interface Enviada {
  rota: string
  chatId: string
  texto?: string
  enquete?: { name: string; options: string[] }
  /** Corpo inteiro que o app mandou para o WAHA. */
  corpo: any
}

export interface WahaFalso {
  /** Status da sessão que o falso responde. */
  status: string
  /** Se preenchido, todo envio responde com este HTTP. */
  falharCom: number | null
  enviadas: Enviada[]
  /** Preço que a brapi falsa responde para cada ticker. */
  cotacoes: Map<string, number>
  /** Mídia recebida, servida em /api/files/<nome>. */
  arquivos: Map<string, Buffer>
  url: string
}

/** API do Claude falsa: responde a fila, na ordem; com ela vazia, HTTP 500. */
export interface ClaudeFalso {
  respostas: Array<{ dados: unknown; parada?: string }>
  /** Corpo de cada pedido recebido. */
  pedidos: any[]
}

export interface Usuario {
  id: string
  numero: string
  token: string
  api: AxiosInstance
}

export interface Ambiente {
  pool: mysql.Pool
  waha: WahaFalso
  claude: ClaudeFalso
  url: string
  /** Cliente da API sem sessão. */
  clienteSemLogin: () => AxiosInstance
  criarUsuario: (campos?: Record<string, unknown>) => Promise<Usuario>
  /** Entrega uma mensagem de WhatsApp pelo webhook e espera a resposta sair; '' se nada saiu em `ate` ms. */
  mandarMensagem: (u: Usuario, texto: string, extra?: Record<string, unknown>, ate?: number) => Promise<string>
  encerrar: () => Promise<void>
}

function lerCorpo(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve) => {
    const partes: Buffer[] = []
    req.on('data', (c) => partes.push(c))
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(partes).toString() || '{}')) } catch { resolve({}) }
    })
  })
}

async function subirFalsos(): Promise<{ waha: WahaFalso; claude: ClaudeFalso; fechar: () => Promise<void> }> {
  const claude: ClaudeFalso = { respostas: [], pedidos: [] }
  const waha: WahaFalso = { status: 'WORKING', falharCom: null, enviadas: [], cotacoes: new Map(), arquivos: new Map(), url: '' }
  let seq = 0

  const servidor = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const json = (status: number, corpo: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(corpo))
    }

    if (url.pathname === '/claude/v1/messages') {
      claude.pedidos.push(await lerCorpo(req))
      const r = claude.respostas.shift()
      if (!r) return json(500, { type: 'error', error: { type: 'api_error', message: 'falha simulada' } })
      return json(200, {
        id: 'msg_falsa', type: 'message', role: 'assistant', model: 'falso',
        content: [{ type: 'text', text: JSON.stringify(r.dados) }],
        stop_reason: r.parada ?? 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 },
      })
    }
    if (url.pathname.startsWith('/api/files/')) {
      const arquivo = waha.arquivos.get(url.pathname.slice('/api/files/'.length))
      if (!arquivo) return json(404, {})
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' })
      return res.end(arquivo)
    }
    if (url.pathname.startsWith('/brapi/quote/')) {
      const symbol = url.pathname.slice('/brapi/quote/'.length)
      const preco = waha.cotacoes.get(symbol)
      return json(preco === undefined ? 404 : 200, {
        results: [{ symbol, shortName: symbol, regularMarketPrice: preco, regularMarketTime: new Date().toISOString() }],
      })
    }
    if (url.pathname.startsWith('/api/sessions/')) return json(200, { name: 'default', status: waha.status })
    if (url.pathname === '/api/contacts/check-exists') {
      const phone = url.searchParams.get('phone')
      return json(200, { numberExists: true, chatId: `${phone}@c.us` })
    }
    if (req.method === 'POST' && url.pathname.startsWith('/api/send')) {
      const corpo = await lerCorpo(req)
      if (waha.falharCom) return json(waha.falharCom, { message: 'falha simulada' })
      waha.enviadas.push({ rota: url.pathname, chatId: corpo.chatId, texto: corpo.text ?? corpo.body, enquete: corpo.poll, corpo })
      return json(201, { id: `falso-${++seq}` })
    }
    return json(200, {})
  })

  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
  waha.url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
  return { waha, claude, fechar: () => new Promise((ok) => { servidor.closeAllConnections(); servidor.close(() => ok()) }) }
}

export async function iniciarAmbiente(): Promise<Ambiente> {
  const host = process.env.TEST_DB_HOST
  if (!host) {
    throw new Error('Defina TEST_DB_HOST, TEST_DB_PORT, TEST_DB_USER e TEST_DB_PASSWORD para os testes de integração')
  }
  const conexao = {
    host,
    port: Number(process.env.TEST_DB_PORT) || 3306,
    user: process.env.TEST_DB_USER || 'root',
    password: process.env.TEST_DB_PASSWORD || '',
  }
  const banco = `rotina_teste_${randomBytes(5).toString('hex')}`

  const raiz = await mysql.createConnection({ ...conexao, multipleStatements: true })
  await raiz.query(`CREATE DATABASE ${banco} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
  await raiz.query(`USE ${banco}`)
  const pasta = path.join(__dirname, '../../../database/migrations')
  for (const arquivo of SCHEMA_INICIAL) await raiz.query(readFileSync(path.join(pasta, arquivo), 'utf8'))

  const { waha, claude, fechar: fecharFalsos } = await subirFalsos()

  Object.assign(process.env, {
    NODE_ENV: 'test',
    DB_HOST: conexao.host,
    DB_PORT: String(conexao.port),
    DB_USER: conexao.user,
    DB_PASSWORD: conexao.password,
    DB_NAME: banco,
    WAHA_URL: waha.url,
    WAHA_API_KEY: 'teste',
    BRAPI_URL: `${waha.url}/brapi`,
    // Porta sem ninguém: os testes usam só as taxas que gravarem em index_rates.
    BCB_URL: 'http://127.0.0.1:1',
    // Sem chave o assistente não existe; o teste dele define uma. O endereço já
    // vai trocado, para nenhuma chave de verdade do ambiente ser usada.
    ANTHROPIC_API_KEY: '',
    ANTHROPIC_BASE_URL: `${waha.url}/claude`,
    LOG_LEVEL: 'error',
    RATE_LIMIT_POR_MINUTO: '100000',
  })

  // Só depois das variáveis: o pool lê o ambiente ao ser importado.
  const { default: pool } = await import('../db')
  // Um import de serviço no topo do teste cria o pool antes da hora, com outro
  // destino. Melhor parar aqui do que rodar migration no banco errado.
  if ((pool as any).pool.config.connectionConfig.database !== banco) {
    throw new Error('O pool do banco foi criado antes do ambiente: importe serviços que usam o banco dentro do teste')
  }
  const { runMigrations } = await import('../migrate')
  const { criarApp } = await import('../app')
  const { criarSessao } = await import('../services/sessions')
  await runMigrations()

  const servidor = criarApp().listen(0, '127.0.0.1')
  await new Promise<void>((ok) => servidor.once('listening', () => ok()))
  const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
  const cliente = (token?: string): AxiosInstance =>
    axios.create({
      baseURL: `${url}/api`,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      validateStatus: () => true,
    })

  let contador = 0
  const criarUsuario = async (campos: Record<string, unknown> = {}): Promise<Usuario> => {
    const numero = `55119${String(80000000 + ++contador)}`
    const dados: Record<string, unknown> = { name: 'Fulano de Teste', whatsapp_number: numero, ...campos }
    const colunas = Object.keys(dados)
    await pool.query(
      `INSERT INTO users (${colunas.join(', ')}) VALUES (${colunas.map(() => '?').join(', ')})`,
      Object.values(dados),
    )
    const [[{ id }]]: any = await pool.query('SELECT id FROM users WHERE whatsapp_number = ?', [dados.whatsapp_number])
    const token = await criarSessao(id, 'teste')
    return { id, numero: String(dados.whatsapp_number), token, api: cliente(token) }
  }

  const mandarMensagem = async (u: Usuario, texto: string, extra: Record<string, unknown> = {}, ate = 3000): Promise<string> => {
    const antes = waha.enviadas.length
    const id = `msg-${randomBytes(6).toString('hex')}`
    await cliente().post('/webhooks/waha-poll', {
      event: 'message',
      payload: { id, from: `${u.numero}@c.us`, fromMe: false, body: texto, ...extra },
    })
    // O webhook responde antes de tratar o comando.
    for (let i = 0; i < ate / 30; i++) {
      if (waha.enviadas.length > antes) return waha.enviadas[waha.enviadas.length - 1].texto ?? ''
      await new Promise((ok) => setTimeout(ok, 30))
    }
    return ''
  }

  const encerrar = async (): Promise<void> => {
    servidor.closeAllConnections()
    await new Promise<void>((ok) => servidor.close(() => ok()))
    await fecharFalsos()
    await pool.end()
    await raiz.query(`DROP DATABASE ${banco}`)
    await raiz.end()
  }

  return { pool: pool as unknown as mysql.Pool, waha, claude, url, clienteSemLogin: () => cliente(), criarUsuario, mandarMensagem, encerrar }
}
