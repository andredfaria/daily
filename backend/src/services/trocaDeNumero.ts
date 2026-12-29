import pool from '../db'
import { registrarAtividade } from './activityLog'
import { ErroHttp } from './erroPublico'
import { conferirCodigo, pedirCodigo } from './otp'
import { buildPhoneCandidates, resolveWhatsAppNumber, sendWhatsAppText } from './waha'

/** Manda ao número novo o código que prova que ele é da pessoa. */
export async function pedirTrocaDeNumero(userId: string, digitos: string): Promise<void> {
  const [[eu]]: any = await pool.query('SELECT whatsapp_number FROM users WHERE id = ?', [userId])
  if (buildPhoneCandidates(digitos, digitos).includes(eu?.whatsapp_number)) {
    throw new ErroHttp(400, 'Este já é o número da sua conta')
  }
  await pedirCodigo(digitos, 'numero', userId)
}

/** O número usado para entrar é também o que recebe os lembretes: só muda com o código enviado a ele. */
export async function confirmarNumero(userId: string, digitos: string, codigo: unknown): Promise<string> {
  // 422 e não 401: a sessão está boa, o código é que não.
  const falha = await conferirCodigo(digitos, codigo, 'numero')
  if (falha) throw new ErroHttp(422, falha.mensagem)

  // Forma que o WhatsApp reconhece (com ou sem o 9º dígito), como no login.
  const numero = await resolveWhatsAppNumber(digitos).catch(() => digitos)
  const [[eu]]: any = await pool.query('SELECT whatsapp_number FROM users WHERE id = ?', [userId])
  if (!eu) throw new ErroHttp(404, 'Usuário não encontrado')

  const [[outro]]: any = await pool.query(
    'SELECT id FROM users WHERE whatsapp_number IN (?) AND id <> ? LIMIT 1',
    [buildPhoneCandidates(digitos, numero), userId],
  )
  if (outro) {
    throw new ErroHttp(409, 'Este número já tem uma conta no Rotina. Entre com ele e apague aquela conta antes de trazer o número para cá.')
  }

  try {
    await pool.query('UPDATE users SET whatsapp_number = ?, updated_at = NOW() WHERE id = ?', [numero, userId])
  } catch (err: any) {
    if (err?.code === 'ER_DUP_ENTRY') throw new ErroHttp(409, 'Este número já tem uma conta no Rotina.')
    throw err
  }
  void registrarAtividade({ userId, kind: 'numero_trocado', meta: { telefone: numero.slice(-4) } })

  // Avisa o número antigo: se a troca não foi da pessoa, é por aqui que ela descobre.
  if (eu.whatsapp_number && eu.whatsapp_number !== numero) {
    sendWhatsAppText(
      eu.whatsapp_number,
      `O número da sua conta no Rotina mudou para o que termina em ${numero.slice(-4)}. O acesso e os lembretes passam a ser por lá.\n\nSe não foi você, abra Configurações em um aparelho ainda conectado e troque de volta.`,
      { userId, tipo: 'numero_trocado' },
    ).catch((err) => console.error('[numero] aviso ao número antigo falhou:', err?.message))
  }
  return numero
}
