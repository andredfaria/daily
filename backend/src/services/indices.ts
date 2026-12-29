import axios from 'axios'
import pool from '../db'
import { formatDateSaoPaulo } from './assetMath'
import type { TaxaDiaria } from './benchmarkMath'
import { somarDias, somarMeses } from './datas'

/**
 * CDI, Selic e IPCA do Banco Central (API SGS, pública e sem chave), guardados em
 * `index_rates`. O app só pede o que falta e, com o Banco Central fora do ar,
 * segue com o que já tem.
 */
const CODIGO = { cdi: 12, selic: 11, ipca: 433 } as const
export type SerieIndice = keyof typeof CODIGO

const DEPOIS_DE_BUSCAR_MS = 6 * 60 * 60 * 1000
const DEPOIS_DE_FALHAR_MS = 10 * 60 * 1000
// A API recusa mais de 10 anos de série diária por consulta.
const ANOS_POR_CONSULTA = 10

const esperarAte = new Map<string, number>()

export function limparEsperaDosIndices(): void {
  esperarAte.clear()
}

// 'AAAA-MM-DD' ↔ 'dd/MM/aaaa', o formato da API nos dois sentidos.
const inverter = (data: string, de: string, para: string): string => data.split(de).reverse().join(para)

async function consultar(serie: SerieIndice, de: string, ate: string): Promise<TaxaDiaria[]> {
  try {
    const { data } = await axios.get(`${process.env.BCB_URL || 'https://api.bcb.gov.br'}/dados/serie/bcdata.sgs.${CODIGO[serie]}/dados`, {
      params: { formato: 'json', dataInicial: inverter(de, '-', '/'), dataFinal: inverter(ate, '-', '/') },
      timeout: 10000,
    })
    if (!Array.isArray(data)) throw new Error('resposta inesperada')
    return data
      .map((d: any) => ({ date: inverter(String(d.data), '/', '-'), pct: Number(d.valor) }))
      .filter((t) => Number.isFinite(t.pct))
  } catch (err: any) {
    // 404 é como a API diz que não há taxa no período (hoje, antes da publicação).
    if (err?.response?.status === 404) return []
    throw err
  }
}

async function buscarEGuardar(serie: SerieIndice, de: string, ate: string): Promise<void> {
  const chave = `${serie}:${de}`
  if (de > ate || Date.now() < (esperarAte.get(chave) ?? 0)) return
  try {
    for (let inicio = de; inicio <= ate;) {
      const limite = somarDias(`${Number(inicio.slice(0, 4)) + ANOS_POR_CONSULTA}${inicio.slice(4)}`, -1)
      const fim = limite < ate ? limite : ate
      const taxas = await consultar(serie, inicio, fim)
      if (taxas.length > 0) {
        await pool.query(
          'INSERT INTO index_rates (series, ref_date, pct) VALUES ? ON DUPLICATE KEY UPDATE pct = VALUES(pct)',
          [taxas.map((t) => [serie, t.date, t.pct])],
        )
      }
      inicio = somarDias(fim, 1)
    }
    esperarAte.set(chave, Date.now() + DEPOIS_DE_BUSCAR_MS)
  } catch (err: any) {
    console.error(`[indices] erro ao buscar ${serie} no Banco Central:`, err.message)
    esperarAte.set(chave, Date.now() + DEPOIS_DE_FALHAR_MS)
  }
}

/** Taxas desde `desde`, em ordem; null quando não há nenhuma e o Banco Central não respondeu. */
export async function obterSerie(serie: SerieIndice, desde: string): Promise<TaxaDiaria[] | null> {
  // Começa em janeiro, com folga para o ano novo: consultas de datas próximas reaproveitam a mesma busca.
  const inicio = `${somarDias(desde, -15).slice(0, 4)}-01-01`
  const hoje = formatDateSaoPaulo(new Date())
  const [[guardado]]: any = await pool.query(
    `SELECT DATE_FORMAT(MIN(ref_date), '%Y-%m-%d') AS primeiro, DATE_FORMAT(MAX(ref_date), '%Y-%m-%d') AS ultimo
       FROM index_rates WHERE series = ?`,
    [serie],
  )
  if (!guardado.primeiro) {
    await buscarEGuardar(serie, inicio, hoje)
  } else {
    await buscarEGuardar(serie, inicio, somarDias(guardado.primeiro, -1))
    const proximo = serie === 'ipca' ? `${somarMeses(guardado.ultimo.slice(0, 7), 1)}-01` : somarDias(guardado.ultimo, 1)
    await buscarEGuardar(serie, proximo, hoje)
  }

  const [rows]: any = await pool.query(
    `SELECT DATE_FORMAT(ref_date, '%Y-%m-%d') AS date, pct FROM index_rates
      WHERE series = ? AND ref_date >= ? ORDER BY ref_date`,
    [serie, inicio],
  )
  return rows.length > 0 ? rows.map((r: any) => ({ date: r.date, pct: Number(r.pct) })) : null
}
