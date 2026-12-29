import rateLimit from 'express-rate-limit'

const PADRAO_POR_MINUTO = 300

/**
 * Teto por usuário nas rotas autenticadas. É folgado de propósito: a Home abre
 * com 7 chamadas e a página de Gastos com outras tantas, então 300/min só pega
 * laço de tela quebrada ou token vazado em script. A chave é o usuário, não o
 * IP: atrás do nginx todas as requisições chegam do mesmo endereço.
 */
export const limiteGeral = rateLimit({
  windowMs: 60 * 1000,
  limit: () => Number(process.env.RATE_LIMIT_POR_MINUTO) || PADRAO_POR_MINUTO,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.userId ?? 'sem-usuario',
  skip: (req) => req.userId === '__service__',
  message: { error: 'Muitas requisições em pouco tempo. Aguarde um minuto e tente de novo.' },
})
