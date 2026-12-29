import type { LinhaExtrato } from '../types'

/** 4 MB do nginx, com folga para o texto escapado em JSON. */
export const TAMANHO_MAXIMO = 3 * 1024 * 1024

/**
 * Texto do arquivo do banco. Muito banco brasileiro ainda exporta em
 * Windows-1252; lido como UTF-8, "Cartão" viraria "Cart�o".
 */
export function decodificar(dados: ArrayBuffer): string {
  const bytes = new Uint8Array(dados)
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

export interface GruposExtrato {
  /** Gastos novos, que vêm marcados. */
  novos: LinhaExtrato[]
  /** Gastos com motivo para ficar de fora. */
  conferir: LinhaExtrato[]
  entradas: LinhaExtrato[]
}

export const agrupar = (linhas: LinhaExtrato[]): GruposExtrato => ({
  novos: linhas.filter((l) => l.tipo === 'gasto' && !l.aviso),
  conferir: linhas.filter((l) => l.tipo === 'gasto' && l.aviso),
  entradas: linhas.filter((l) => l.tipo === 'receita'),
})

/** Troca a categoria da linha e das outras com o mesmo nome. Devolve também quantas mudaram. */
export function trocarCategoria(linhas: LinhaExtrato[], ref: string, categoria: string): { linhas: LinhaExtrato[]; iguais: number } {
  const alvo = linhas.find((l) => l.ref === ref)
  if (!alvo) return { linhas, iguais: 0 }
  let iguais = 0
  const novas = linhas.map((l) => {
    if (l.tipo !== 'gasto' || l.descricao !== alvo.descricao || l.categoria === categoria) return l
    iguais++
    return { ...l, categoria }
  })
  return { linhas: novas, iguais }
}

/** "2 gastos e 1 receita" */
export function contagem(gastos: number, receitas: number): string {
  const partes = [
    gastos > 0 && `${gastos} ${gastos === 1 ? 'gasto' : 'gastos'}`,
    receitas > 0 && `${receitas} ${receitas === 1 ? 'receita' : 'receitas'}`,
  ].filter(Boolean)
  return partes.join(' e ') || 'nada'
}
