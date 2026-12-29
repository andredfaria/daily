import { describe, expect, it } from 'vitest'
import type { LinhaExtrato } from '../../types'
import { agrupar, contagem, decodificar, trocarCategoria } from '../extrato'

const linha = (ref: string, campos: Partial<LinhaExtrato> = {}): LinhaExtrato => ({
  ref, tipo: 'gasto', data: '2026-12-10', descricao: 'Padaria', valor: 10, categoria: 'outro', marcada: true, aviso: null, ...campos,
})
const bytes = (...n: number[]) => new Uint8Array(n).buffer

describe('decodificar', () => {
  it('UTF-8, Windows-1252 e UTF-16', () => {
    expect(decodificar(new TextEncoder().encode('Cartão').buffer as ArrayBuffer)).toBe('Cartão')
    expect(decodificar(bytes(0x43, 0x61, 0x72, 0x74, 0xe3, 0x6f))).toBe('Cartão')
    expect(decodificar(bytes(0xff, 0xfe, 0xe3, 0x00)).replace('\ufeff', '')).toBe('ã')
  })
})

describe('prévia', () => {
  it('separa novos, para conferir e entradas', () => {
    const g = agrupar([linha('a'), linha('b', { aviso: 'Já anotado' }), linha('c', { tipo: 'receita', categoria: null }), linha('d', { tipo: 'receita', categoria: null, aviso: 'Estorno' })])
    expect([g.novos, g.conferir, g.entradas].map((l) => l.map((x) => x.ref))).toEqual([['a'], ['b'], ['c', 'd']])
  })

  it('trocar a categoria vale para os lançamentos de mesmo nome', () => {
    const { linhas, iguais } = trocarCategoria([linha('a'), linha('b'), linha('c', { descricao: 'Uber' }), linha('d', { categoria: 'restaurante' })], 'a', 'restaurante')
    expect(iguais).toBe(2)
    expect(linhas.map((l) => l.categoria)).toEqual(['restaurante', 'restaurante', 'outro', 'restaurante'])
  })
})

describe('contagem', () => {
  it('singular, plural e só um dos tipos', () => {
    expect(contagem(1, 0)).toBe('1 gasto')
    expect(contagem(3, 1)).toBe('3 gastos e 1 receita')
    expect(contagem(0, 2)).toBe('2 receitas')
    expect(contagem(0, 0)).toBe('nada')
  })
})
