import { randomInt, timingSafeEqual } from 'crypto'
import pool from '../db'
import { descreverErroEnvio, registrarAtividade } from './activityLog'
import { ErroHttp } from './erroPublico'
import { buildPhoneCandidates, sendWhatsAppOtpButton, sendWhatsAppText, WhatsAppNumberNotFoundError } from './waha'

/** Um código pedido para trocar de número não abre sessão, nem o contrário. */
export type FinalidadeCodigo = 'login' | 'numero'

const FRASE: Record<FinalidadeCodigo, string> = {
  login: 'Seu código de acesso Rotina',
  numero: 'Código para usar este número no Rotina',
}

const NAO_ENCONTRADO = 'Número não encontrado no WhatsApp. Verifique o número e tente novamente.'

/** Só os dígitos do telefone; menos de 10 não é telefone. */
export function lerTelefone(valor: unknown): string {
  const digitos = String(valor ?? '').replace(/\D/g, '')
  if (digitos.length < 10 || digitos.length > 15) throw new ErroHttp(400, 'Número de telefone inválido')
  return digitos
}

// Quem pediu código: usuário quando o número já existe (com ou sem o 9º dígito).
async function registrarPedido(digitos: string, userId: string | null, status: 'ok' | 'falha', erro?: string): Promise<void> {
  let quem = userId
  if (!quem) {
    try {
      const numeros = buildPhoneCandidates(digitos, digitos)
      const [rows]: any = await pool.query('SELECT id FROM users WHERE whatsapp_number IN (?) LIMIT 1', [numeros])
      quem = rows[0]?.id ?? null
    } catch { /* sem usuário no log: segue */ }
  }
  void registrarAtividade({ userId: quem, kind: 'otp_pedido', status, error: erro ?? null, meta: { telefone: digitos.slice(-4) } })
}

async function enviar(digitos: string, codigo: string, finalidade: FinalidadeCodigo, userId: string | null): Promise<void> {
  const ctx = { userId, tipo: 'otp' }
  try {
    await sendWhatsAppOtpButton(digitos, codigo, ctx, FRASE[finalidade])
  } catch (erro) {
    if (erro instanceof WhatsAppNumberNotFoundError) throw erro
    // sendButtons indisponível (tier Core ou descontinuado): duas mensagens de texto.
    console.warn('[otp] sendButtons indisponível — usando texto')
    await sendWhatsAppText(digitos, `${FRASE[finalidade]} (válido por 5 min):`, ctx)
    await sendWhatsAppText(digitos, codigo, ctx)
  }
}

/** Gera e manda um código de 6 dígitos, com teto de 1 por minuto e 5 por hora por número. */
export async function pedirCodigo(digitos: string, finalidade: FinalidadeCodigo, userId: string | null = null): Promise<{ dev: boolean }> {
  const dev = process.env.DEV_OTP_BYPASS === 'true'
  if (dev) {
    // Sem os códigos anteriores, tentativa e validade não travam o teste local.
    await pool.query('DELETE FROM otp_codes WHERE phone_number = ? AND used = FALSE', [digitos])
  } else {
    const [[{ minuto, hora }]]: any = await pool.query(
      `SELECT COALESCE(SUM(created_at > DATE_SUB(NOW(), INTERVAL 1 MINUTE)), 0) AS minuto, COUNT(*) AS hora
         FROM otp_codes WHERE phone_number = ? AND created_at > DATE_SUB(NOW(), INTERVAL 1 HOUR)`,
      [digitos],
    )
    if (Number(minuto) > 0) throw new ErroHttp(429, 'Aguarde 1 minuto antes de solicitar novo código')
    if (Number(hora) >= 5) throw new ErroHttp(429, 'Limite de tentativas excedido. Tente novamente em 1 hora')
  }

  const codigo = String(randomInt(100000, 1000000))
  await pool.query(
    `INSERT INTO otp_codes (id, phone_number, code, purpose, expires_at) VALUES (UUID(), ?, ?, ?, DATE_ADD(NOW(), INTERVAL 5 MINUTE))`,
    [digitos, codigo, finalidade],
  )

  if (dev) {
    console.log(`[dev-otp] phone=${digitos} code=${codigo}`)
    void registrarPedido(digitos, userId, 'ok')
    return { dev }
  }

  try {
    await enviar(digitos, codigo, finalidade, userId)
  } catch (erro) {
    void registrarPedido(digitos, userId, 'falha', descreverErroEnvio(erro))
    if (erro instanceof WhatsAppNumberNotFoundError) throw new ErroHttp(400, NAO_ENCONTRADO)
    throw erro
  }
  void registrarPedido(digitos, userId, 'ok')
  return { dev }
}

/** Confere e gasta o código. Devolve null se valeu, ou por que não valeu. */
export async function conferirCodigo(
  digitos: string,
  informado: unknown,
  finalidade: FinalidadeCodigo,
): Promise<{ mensagem: string; motivo: string } | null> {
  const [[linha]]: any = await pool.query(
    `SELECT id, code FROM otp_codes
      WHERE phone_number = ? AND purpose = ? AND used = FALSE AND expires_at > NOW()
      ORDER BY created_at DESC LIMIT 1`,
    [digitos, finalidade],
  )
  if (!linha) return { mensagem: 'Código inválido ou expirado', motivo: 'código inválido ou expirado' }

  // Conta a tentativa antes de comparar, e só se ainda houver tentativas.
  const [tentativa]: any = await pool.query(
    'UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ? AND used = FALSE AND attempts < 5 AND expires_at > NOW()',
    [linha.id],
  )
  if (!tentativa.affectedRows) {
    return { mensagem: 'Código bloqueado por excesso de tentativas ou expirado', motivo: 'código bloqueado ou expirado' }
  }

  const certo = Buffer.from(linha.code)
  const dado = Buffer.from(String(informado ?? '').trim())
  if (certo.length !== dado.length || !timingSafeEqual(certo, dado)) {
    return { mensagem: 'Código incorreto', motivo: 'código incorreto' }
  }

  // Duas confirmações ao mesmo tempo: só uma gasta o código.
  const [gasto]: any = await pool.query('UPDATE otp_codes SET used = TRUE WHERE id = ? AND used = FALSE', [linha.id])
  if (!gasto.affectedRows) return { mensagem: 'Código inválido ou expirado', motivo: 'código já usado' }
  return null
}
