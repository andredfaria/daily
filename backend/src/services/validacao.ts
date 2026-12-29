import { NextFunction, Request, Response } from 'express'
import { z } from 'zod'
import { dataValida } from './expenseGoals'
import { parseValor } from './whatsappCommands'
import { MAX_NOTES, MAX_URL } from './expensePurchase'

/**
 * Validação do corpo das requisições com Zod. Barra na porta o que antes virava
 * 500 no banco (texto maior que a coluna, data inexistente, objeto no lugar de
 * texto). As regras de negócio que dependem de outros campos ou do que já está
 * gravado continuam nos serviços (billValidation, expensePurchase...).
 */

// Mensagens genéricas em minúscula: mensagemDoErro põe o nome do campo na
// frente. As escritas no próprio schema começam em maiúscula e saem sozinhas.
z.config({
  customError: (f) => {
    switch (f.code) {
      case 'invalid_type': return f.input === undefined ? 'campo obrigatório' : 'tipo inválido'
      case 'invalid_value': return `use um de: ${f.values.join(', ')}`
      case 'too_big':
        if (f.origin === 'string') return `no máximo ${f.maximum} caracteres`
        return f.origin === 'array' ? `no máximo ${f.maximum} itens` : `deve ser no máximo ${f.maximum}`
      case 'too_small':
        if (f.origin === 'string') return `no mínimo ${f.minimum} caracteres`
        return f.origin === 'array' ? `no mínimo ${f.minimum} itens` : `deve ser no mínimo ${f.minimum}`
      default: return 'valor inválido'
    }
  },
})

/** Teto de DECIMAL(10,2), a coluna de quase todo valor em reais. */
export const VALOR_MAXIMO = 99_999_999.99

const centavos = (v: number): number => Math.round(v * 100) / 100

/** Número do JSON ou texto digitado ("1.234,56", "R$ 45"); sai arredondado em centavos. */
const emReais = z.union([z.number(), z.string().max(40)], { error: 'Valor inválido' }).transform((v, ctx) => {
  const n = typeof v === 'number' ? v : parseValor(v)
  if (n === null || !Number.isFinite(n) || Math.abs(n) > VALOR_MAXIMO) {
    ctx.addIssue({ code: 'custom', message: 'Valor inválido' })
    return z.NEVER
  }
  return centavos(n)
})

/** Valor em reais maior que zero. */
export const dinheiro = emReais.refine((v) => v > 0, { error: 'Informe um valor maior que zero' })

/** Valor em reais, zero ou mais. */
export const dinheiroOuZero = emReais.refine((v) => v >= 0, { error: 'O valor não pode ser negativo' })

export const dataISO = z.string().refine(dataValida, { error: 'Data inválida: use AAAA-MM-DD' })

export const mesISO = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, { error: 'Mês inválido: use AAAA-MM' })

/** Texto obrigatório, sem espaço nas pontas, até `max` caracteres. */
export const texto = (max: number, campo = 'Texto') =>
  z.string({ error: `${campo}: preencha este campo` }).trim()
    .min(1, { error: `${campo}: preencha este campo` })
    .max(max, { error: `${campo}: no máximo ${max} caracteres` })

/** Texto opcional: vazio vira null. */
export const textoOpcional = (max: number, campo = 'Texto') =>
  z.string().trim().max(max, { error: `${campo}: no máximo ${max} caracteres` })
    .transform((v) => v || null).nullable()

/** Primeira falha em uma frase, pronta para mostrar na tela. */
export function mensagemDoErro(erro: z.ZodError): string {
  const falha = erro.issues[0]
  if (!falha) return 'Requisição inválida'
  const generica = /^[a-zà-ú]/.test(falha.message)
  const campo = falha.path.join('.')
  return generica && campo ? `${campo}: ${falha.message}` : falha.message
}

/** Valida e troca req.body pelo resultado (já aparado, convertido e tipado). */
export function validarCorpo(schema: z.ZodType) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const r = schema.safeParse(req.body ?? {})
    if (!r.success) {
      res.status(400).json({ error: mensagemDoErro(r.error) })
      return
    }
    req.body = r.data
    next()
  }
}

// ─── Formato dos corpos das rotas antigas ──────────────────────────────────
// Só tipo e tamanho: o que é obrigatório depende de POST/PATCH e do tipo de
// recorrência, e já é decidido por validarConta, validarGasto e validarCampos.
// loose() porque as rotas escolhem as colunas por lista própria.

const numeroOuTexto = z.union([z.number(), z.string().max(40)])
const booleano = z.union([z.boolean(), z.literal(0), z.literal(1)])
const dataDoBanco = z.string().max(40)
  .refine((v) => v === '' || dataValida(v.slice(0, 10)), { error: 'Data inválida: use AAAA-MM-DD' })
  // Coluna DATE: '' viraria erro e a hora de um ISO completo não interessa.
  .transform((v) => (v === '' ? null : v.slice(0, 10)))

export const corpoConta = z.looseObject({
  name: z.string().trim().max(255),
  description: z.string().max(5000).nullable(),
  category: z.string().max(36).nullable(),
  amount: numeroOuTexto,
  is_fixed: booleano,
  is_active: booleano,
  recurrence_type: z.string().max(20),
  recurrence_day_of_month: numeroOuTexto.nullable(),
  recurrence_day_of_week: numeroOuTexto.nullable(),
  due_date: dataDoBanco.nullable(),
  days_before_alert: numeroOuTexto,
  installments: numeroOuTexto.nullable(),
  shared: booleano,
}).partial()

export const corpoMetodoDePagamento = z.looseObject({
  type: z.enum(['pix', 'boleto']),
  pix_key_type: z.enum(['cpf', 'email', 'phone', 'random']).nullable(),
  // Cifrada (AES-GCM em base64) a chave cresce ~2x e a coluna tem 255.
  pix_key: z.string().max(140).nullable(),
  pix_beneficiary: z.string().max(255).nullable(),
  boleto_code: z.string().max(500).nullable(),
  is_primary: booleano,
}).partial()

export const corpoGasto = z.looseObject({
  amount: numeroOuTexto,
  description: z.string().max(500),
  category: z.string().max(36).nullable(),
  spent_on: z.string().refine(dataValida, { error: 'spent_on deve estar no formato YYYY-MM-DD' }),
  kind: z.string().max(20),
  product_url: z.string().max(MAX_URL + 100).nullable(),
  notes: z.string().max(MAX_NOTES + 100).nullable(),
}).partial()

export const corpoAtivo = z.looseObject({
  ticker: z.string().max(40),
  kind: z.string().max(20),
  quantity: numeroOuTexto,
  avg_price: numeroOuTexto,
  target_price: numeroOuTexto.nullable(),
  stop_price: numeroOuTexto.nullable(),
  /** Desde quando a posição informada vale; sem ela, hoje. */
  since: dataISO,
}).partial()
