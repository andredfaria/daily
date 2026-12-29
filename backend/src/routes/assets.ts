import { Router, Request, Response } from 'express'
import pool from '../db'
import { fetchQuote, validateTicker, MotivoIndisponivel } from '../services/quotes'
import {
  AssetKind,
  formatDateSaoPaulo,
  investedValue,
  currentValue,
  profitLoss,
  profitLossPct,
} from '../services/assetMath'
import { buscarCdi, buscarIbov } from '../services/benchmarks'
import { definirPosicao, removerAtivo, renomearNoHistorico, resumoDosAtivos } from '../services/operacoesStore'
import { rendaFixaEm, seriesPara, titulosDoUsuario } from '../services/rendaFixaStore'
import { centavos, somarDias } from '../services/datas'
import { rota } from '../middleware/rota'
import { montarComparativo } from '../services/benchmarkMath'
import { corpoAtivo, validarCorpo } from '../services/validacao'

const router = Router()

const KINDS: AssetKind[] = ['stock', 'fii', 'crypto']

// Ticker normalizado (maiúsculo, sem espaços): letras, números, ponto ou hífen,
// no máximo 20 caracteres. Barra o INSERT estourando por tamanho, string numérica
// tipo "1e400" (vira Infinity, ver validarCampos) e interpolação na URL da brapi
// (ex.: "../QUOTE/X" vazando o Bearer token para um caminho arbitrário).
const TICKER_REGEX = /^[A-Z0-9.\-]{1,20}$/

// Valida e normaliza os campos numéricos vindos do corpo da requisição.
// Devolve a mensagem de erro quando algo é inválido, ou null quando está tudo certo.
// Number.isFinite (em vez de isNaN) rejeita também Infinity/-Infinity — "1e400" é um
// número válido para isNaN, mas estoura a coluna DECIMAL no INSERT.
function validarCampos(body: any): string | null {
  if (body.quantity !== undefined && (!Number.isFinite(Number(body.quantity)) || Number(body.quantity) < 0)) {
    return 'quantidade deve ser um número maior ou igual a zero'
  }
  if (body.avg_price !== undefined && (!Number.isFinite(Number(body.avg_price)) || Number(body.avg_price) < 0)) {
    return 'preço médio deve ser um número maior ou igual a zero'
  }
  for (const campo of ['target_price', 'stop_price'] as const) {
    const valor = body[campo]
    if (valor !== undefined && valor !== null && (!Number.isFinite(Number(valor)) || Number(valor) <= 0)) {
      return `${campo === 'target_price' ? 'preço-alvo' : 'stop'} deve ser um número maior que zero`
    }
  }
  return null
}

// Converte os campos DECIMAL vindos do mysql2 (string) para number,
// preservando null em target_price/stop_price. Normaliza is_active (1/0 do MySQL)
// para booleano. Usado nas rotas de escrita para devolver a linha no mesmo formato
// que o GET já entrega.
// Resposta para quando a brapi não devolveu cotação. Dizer o motivo real importa:
// ticker errado o usuário corrige sozinho, mas "criptomoedas exigem plano pago"
// ele nunca ia descobrir por trás de um "não encontrei cotação".
function responderIndisponivel(res: Response, symbol: string, motivo?: MotivoIndisponivel) {
  if (motivo === 'plano_nao_cobre') {
    return res.status(422).json({
      error: `o plano atual da brapi.dev não cobre ${symbol} — confira o token em BRAPI_TOKEN`,
    })
  }
  if (motivo === 'falha_na_consulta') {
    return res.status(503).json({
      error: `não consegui consultar a cotação de ${symbol} agora — tente de novo em instantes`,
    })
  }
  return res.status(422).json({ error: `não encontrei cotação para ${symbol}` })
}

function numerarAtivo(a: any): any {
  return {
    ...a,
    quantity: Number(a.quantity),
    avg_price: Number(a.avg_price),
    target_price: a.target_price === null ? null : Number(a.target_price),
    stop_price: a.stop_price === null ? null : Number(a.stop_price),
    is_active: !!a.is_active,
  }
}

// GET /api/assets — lista com cotação e resultado calculado
router.get('/', async (req: Request, res: Response) => {
  try {
    const [[rows], resumos]: any = await Promise.all([
      pool.query('SELECT * FROM assets WHERE user_id = ? ORDER BY ticker ASC', [req.userId]),
      resumoDosAtivos(req.userId!),
    ])

    const comCotacao = await Promise.all(
      rows.map(async (a: any) => {
        const quote = await fetchQuote(a.ticker, a.kind)
        const quantity = Number(a.quantity)
        const avgPrice = Number(a.avg_price)
        const price = quote ? quote.price : (a.last_price === null ? null : Number(a.last_price))
        const resumo = resumos.get(a.id) ?? { proventos: 0, realizado: 0, aplicado: 0 }
        // Retorno total: a posição de hoje, o que já foi vendido e os proventos.
        const semPreco = price === null && quantity > 0
        const retorno = semPreco
          ? null
          : centavos((quantity > 0 ? profitLoss(quantity, avgPrice, price!) : 0) + resumo.realizado + resumo.proventos)

        return {
          ...a,
          quantity,
          avg_price: avgPrice,
          target_price: a.target_price === null ? null : Number(a.target_price),
          stop_price: a.stop_price === null ? null : Number(a.stop_price),
          is_active: !!a.is_active,
          short_name: quote?.shortName ?? a.ticker,
          current_price: price,
          quote_stale: !quote,
          invested_value: investedValue(quantity, avgPrice),
          current_value: price === null ? null : currentValue(quantity, price),
          profit_loss: price === null ? null : profitLoss(quantity, avgPrice, price),
          profit_loss_pct: price === null ? null : profitLossPct(avgPrice, price),
          dividends: resumo.proventos,
          realized: resumo.realizado,
          applied: resumo.aplicado,
          total_return: retorno,
          total_return_pct: retorno === null || resumo.aplicado <= 0 ? null : (retorno / resumo.aplicado) * 100,
        }
      })
    )

    res.json(comCotacao)
  } catch (err: any) {
    console.error('[assets] erro no GET /:', err.message)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// GET /api/assets/history — evolução diária do patrimônio a partir dos snapshots.
// Precisa vir antes de qualquer rota /:id, senão "history" é lido como id.
router.get('/history', async (req: Request, res: Response) => {
  try {
    const bruto = Number(req.query.days)
    const days = Number.isFinite(bruto) ? Math.min(Math.max(Math.trunc(bruto), 1), 365) : 90

    const desde = new Date()
    desde.setDate(desde.getDate() - days)

    const [rows]: any = await pool.query(
      `SELECT DATE_FORMAT(snapshot_date, '%Y-%m-%d') AS date,
              SUM(price * quantity)     AS current_value,
              SUM(avg_price * quantity) AS invested_value
         FROM asset_snapshots
        WHERE user_id = ? AND snapshot_date >= ?
        GROUP BY snapshot_date
        ORDER BY snapshot_date`,
      [req.userId, desde]
    )

    const variavel = new Map<string, any>(rows.map((r: any) => [r.date, r]))
    const titulos = await titulosDoUsuario(req.userId!)
    const series = await seriesPara(titulos)

    // Só renda fixa: não há snapshot, mas a curva dá o valor de qualquer dia.
    const datas = [...variavel.keys()]
    if (datas.length === 0 && titulos.length > 0) {
      const hoje = formatDateSaoPaulo(new Date())
      const primeiro = titulos.reduce((menor, t) => (t.inicio < menor ? t.inicio : menor), hoje)
      const inicio = somarDias(hoje, -days)
      for (let d = primeiro > inicio ? primeiro : inicio; d <= hoje; d = somarDias(d, 1)) datas.push(d)
    }

    res.json({
      pontos: datas.map((date) => {
        const fixa = rendaFixaEm(titulos, series, date)
        const r = variavel.get(date)
        return {
          date,
          current_value: centavos(Number(r?.current_value ?? 0) + fixa.valor),
          invested_value: centavos(Number(r?.invested_value ?? 0) + fixa.aplicado),
        }
      }),
    })
  } catch (err: any) {
    console.error('[assets] erro ao buscar histórico:', err.message)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// GET /api/assets/benchmark — rentabilidade da carteira contra CDI e IBOV, em %
// acumulado desde o primeiro snapshot da janela. Também precisa vir antes de /:id.
router.get('/benchmark', async (req: Request, res: Response) => {
  try {
    const bruto = Number(req.query.days)
    const days = Number.isFinite(bruto) ? Math.min(Math.max(Math.trunc(bruto), 1), 365) : 90

    const desde = new Date()
    desde.setDate(desde.getDate() - days)

    const [rows]: any = await pool.query(
      `SELECT asset_id, DATE_FORMAT(snapshot_date, '%Y-%m-%d') AS date, price, quantity
         FROM asset_snapshots
        WHERE user_id = ? AND snapshot_date >= ?
        ORDER BY snapshot_date`,
      [req.userId, desde]
    )

    const snapshots = rows.map((r: any) => ({
      assetId: r.asset_id,
      date: r.date,
      price: Number(r.price),
      quantity: Number(r.quantity),
    }))

    if (snapshots.length === 0) {
      return res.json({ pontos: [], cdi_disponivel: false, ibov_disponivel: false })
    }

    // CDI e IBOV são independentes: um fora do ar não segura o outro.
    const [cdi, ibov] = await Promise.all([buscarCdi(snapshots[0].date), buscarIbov(days)])
    const pontos = montarComparativo(snapshots, cdi, ibov)

    res.json({
      pontos,
      cdi_disponivel: pontos.some((p) => p.cdi !== null),
      ibov_disponivel: pontos.some((p) => p.ibov !== null),
    })
  } catch (err: any) {
    console.error('[assets] erro ao montar comparativo:', err.message)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// POST /api/assets
router.post('/', validarCorpo(corpoAtivo), async (req: Request, res: Response) => {
  // Declarado fora do try para ficar acessível no catch (ER_DUP_ENTRY da corrida
  // SELECT→INSERT precisa da mesma mensagem 409 do caminho já detectado acima).
  let symbol: string | undefined
  try {
    const {
      ticker, kind = 'stock', quantity = 0, avg_price = 0,
      target_price = null, stop_price = null,
    } = req.body

    if (!ticker || typeof ticker !== 'string' || !ticker.trim()) {
      return res.status(400).json({ error: 'ticker é obrigatório' })
    }
    if (!KINDS.includes(kind)) {
      return res.status(400).json({ error: `tipo inválido — use um de: ${KINDS.join(', ')}` })
    }
    const erro = validarCampos(req.body)
    if (erro) return res.status(400).json({ error: erro })

    symbol = ticker.trim().toUpperCase()
    if (!TICKER_REGEX.test(symbol)) {
      return res.status(400).json({ error: 'ticker inválido — use letras, números, ponto ou hífen, até 20 caracteres' })
    }

    const [existente]: any = await pool.query(
      'SELECT id FROM assets WHERE user_id = ? AND ticker = ?',
      [req.userId, symbol]
    )
    if (existente.length) {
      return res.status(409).json({ error: `${symbol} já está na sua carteira` })
    }

    const check = await validateTicker(symbol, kind)
    if (!check.ok) return responderIndisponivel(res, symbol, check.motivo)

    await pool.query(
      `INSERT INTO assets (user_id, ticker, kind, quantity, avg_price, target_price, stop_price)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [req.userId, symbol, kind, Number(quantity), Number(avg_price),
       target_price === null ? null : Number(target_price),
       stop_price === null ? null : Number(stop_price)]
    )

    const [criado]: any = await pool.query(
      'SELECT * FROM assets WHERE user_id = ? AND ticker = ?',
      [req.userId, symbol]
    )
    if (Number(quantity) > 0) {
      await definirPosicao(req.userId!, criado[0].id, Number(quantity), Number(avg_price), req.body.since)
    }
    res.status(201).json(numerarAtivo(criado[0]))
  } catch (err: any) {
    // Duas requisições simultâneas do mesmo ticker passam pelo SELECT e uma bate
    // na unique key — mesma resposta 409 do caminho já detectado, não 500.
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: `${symbol} já está na sua carteira` })
    }
    console.error('[assets] erro no POST /:', err.message)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// PATCH /api/assets/:id
router.patch('/:id', validarCorpo(corpoAtivo), async (req: Request, res: Response) => {
  let symbolFinal: string | undefined
  try {
    const erro = validarCampos(req.body)
    if (erro) return res.status(400).json({ error: erro })

    if (req.body.is_active !== undefined && typeof req.body.is_active !== 'boolean') {
      return res.status(400).json({ error: 'is_active deve ser booleano' })
    }

    // Ticker e tipo passaram a ser editáveis: quem cadastrou PETR3 no lugar de
    // PETR4 corrige no mesmo ativo, sem apagar e perder o histórico de snapshots.
    let novoTicker: string | undefined
    if (req.body.ticker !== undefined) {
      if (typeof req.body.ticker !== 'string' || !req.body.ticker.trim()) {
        return res.status(400).json({ error: 'ticker é obrigatório' })
      }
      const normalizado: string = req.body.ticker.trim().toUpperCase()
      if (!TICKER_REGEX.test(normalizado)) {
        return res.status(400).json({ error: 'ticker inválido — use letras, números, ponto ou hífen, até 20 caracteres' })
      }
      novoTicker = normalizado
    }

    let novoKind: AssetKind | undefined
    if (req.body.kind !== undefined) {
      if (!KINDS.includes(req.body.kind)) {
        return res.status(400).json({ error: `tipo inválido — use um de: ${KINDS.join(', ')}` })
      }
      novoKind = req.body.kind
    }

    const [[atual]]: any = await pool.query(
      'SELECT * FROM assets WHERE id = ? AND user_id = ?',
      [req.params.id, req.userId]
    )
    if (!atual) return res.status(404).json({ error: 'ativo não encontrado' })

    const campos: string[] = []
    const valores: any[] = []

    // Quantidade e preço médio saem das operações: a mudança entra lá e volta para cá.
    const novaQuantidade = req.body.quantity === undefined ? Number(atual.quantity) : Number(req.body.quantity)
    const novoMedio = req.body.avg_price === undefined ? Number(atual.avg_price) : Number(req.body.avg_price)
    const mudouPosicao = novaQuantidade !== Number(atual.quantity) || novoMedio !== Number(atual.avg_price)

    for (const campo of ['target_price', 'stop_price'] as const) {
      if (req.body[campo] !== undefined) {
        campos.push(`${campo} = ?`)
        valores.push(req.body[campo] === null ? null : Number(req.body[campo]))
      }
    }
    if (req.body.is_active !== undefined) {
      campos.push('is_active = ?')
      valores.push(req.body.is_active ? 1 : 0)
    }

    // Mudar o preço-alvo ou o stop reabre o alerta correspondente: sem isso, quem
    // sobe o alvo depois de um disparo fica com o alerta pausado para sempre, sem
    // entender por quê. Só zera quando o valor de fato muda.
    if (req.body.target_price !== undefined) {
      const novoAlvo = req.body.target_price === null ? null : Number(req.body.target_price)
      const alvoAtual = atual.target_price === null ? null : Number(atual.target_price)
      if (novoAlvo !== alvoAtual) campos.push('target_triggered_at = NULL')
    }
    if (req.body.stop_price !== undefined) {
      const novoStop = req.body.stop_price === null ? null : Number(req.body.stop_price)
      const stopAtual = atual.stop_price === null ? null : Number(atual.stop_price)
      if (novoStop !== stopAtual) campos.push('stop_triggered_at = NULL')
    }

    symbolFinal = novoTicker ?? atual.ticker
    const kindFinal: AssetKind = novoKind ?? atual.kind

    if (symbolFinal !== atual.ticker || kindFinal !== atual.kind) {
      if (symbolFinal !== atual.ticker) {
        const [duplicado]: any = await pool.query(
          'SELECT id FROM assets WHERE user_id = ? AND ticker = ? AND id <> ?',
          [req.userId, symbolFinal, req.params.id]
        )
        if (duplicado.length) {
          return res.status(409).json({ error: `${symbolFinal} já está na sua carteira` })
        }
      }

      const check = await validateTicker(symbolFinal!, kindFinal)
      if (!check.ok) return responderIndisponivel(res, symbolFinal!, check.motivo)

      campos.push('ticker = ?', 'kind = ?')
      valores.push(symbolFinal, kindFinal)
      // Virou outro papel: a última cotação e os alertas já disparados eram do
      // ativo anterior e não valem mais nada aqui.
      campos.push(
        'last_price = NULL',
        'last_quote_at = NULL',
        'target_triggered_at = NULL',
        'stop_triggered_at = NULL',
      )
    }

    const enviouPosicao = req.body.quantity !== undefined || req.body.avg_price !== undefined
    if (!campos.length && !enviouPosicao) return res.status(400).json({ error: 'nenhum campo para atualizar' })

    if (campos.length) {
      valores.push(req.params.id, req.userId)
      const [result]: any = await pool.query(
        `UPDATE assets SET ${campos.join(', ')} WHERE id = ? AND user_id = ?`,
        valores
      )
      if (!result.affectedRows) return res.status(404).json({ error: 'ativo não encontrado' })
      if (symbolFinal !== atual.ticker || kindFinal !== atual.kind) await renomearNoHistorico(req.params.id, symbolFinal!, kindFinal)
    }
    if (mudouPosicao) await definirPosicao(req.userId!, req.params.id, novaQuantidade, novoMedio)

    const [rows]: any = await pool.query(
      'SELECT * FROM assets WHERE id = ? AND user_id = ?',
      [req.params.id, req.userId]
    )
    res.json(numerarAtivo(rows[0]))
  } catch (err: any) {
    // Renomear para um ticker que outra requisição acabou de gravar bate na
    // unique key — mesma resposta 409 do caminho já detectado, não 500.
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: `${symbolFinal} já está na sua carteira` })
    }
    console.error('[assets] erro no PATCH /:id:', err.message)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// POST /api/assets/:id/rearm — reativa os alertas pausados
router.post('/:id/rearm', async (req: Request, res: Response) => {
  try {
    const [result]: any = await pool.query(
      `UPDATE assets SET target_triggered_at = NULL, stop_triggered_at = NULL
        WHERE id = ? AND user_id = ?`,
      [req.params.id, req.userId]
    )
    if (!result.affectedRows) return res.status(404).json({ error: 'ativo não encontrado' })

    const [rows]: any = await pool.query(
      'SELECT * FROM assets WHERE id = ? AND user_id = ?',
      [req.params.id, req.userId]
    )
    res.json(numerarAtivo(rows[0]))
  } catch (err: any) {
    console.error('[assets] erro no POST /:id/rearm:', err.message)
    res.status(500).json({ error: 'Erro interno do servidor' })
  }
})

// DELETE /api/assets/:id
// Vendas e proventos continuam no relatório de IR, a menos de ?historico=apagar.
router.delete('/:id', rota(async (req, res) => {
  await removerAtivo(req.userId!, req.params.id, req.query.historico === 'apagar')
  res.status(204).send()
}))

export default router
