import { describe, expect, it } from 'vitest'
import {
  CORES_CONFETE,
  DURACAO_CONFETE_MS,
  gerarParticulasConfete,
  posicaoParticulaEm,
  type ParticulaConfete,
} from '../confete'

describe('gerarParticulasConfete', () => {
  it('gera a quantidade pedida a partir da origem do clique', () => {
    const particulas = gerarParticulasConfete({ x: 120, y: 240 }, 12, () => 0.5)

    expect(particulas).toHaveLength(12)
    for (const p of particulas) {
      expect(p.origemX).toBe(120)
      expect(p.origemY).toBe(240)
      expect(p.vy).toBeLessThan(0) // estouro inicial para cima
      expect(p.largura).toBeGreaterThan(0)
      expect(p.altura).toBeGreaterThan(0)
      expect(CORES_CONFETE).toContain(p.cor)
      expect(p.atrasoMs).toBeGreaterThanOrEqual(0)
      expect(p.atrasoMs + p.vidaMs).toBeLessThanOrEqual(DURACAO_CONFETE_MS)
      expect(p.vidaMs).toBeGreaterThan(0)
    }
  })

  it('quantidade zero ou negativa não cria partículas', () => {
    expect(gerarParticulasConfete({ x: 0, y: 0 }, 0)).toEqual([])
    expect(gerarParticulasConfete({ x: 0, y: 0 }, -5)).toEqual([])
  })

  it('aceita aleatório extremo (1) sem estourar as cores nem a duração', () => {
    const [p] = gerarParticulasConfete({ x: 0, y: 0 }, 1, () => 1)
    expect(CORES_CONFETE).toContain(p.cor)
    expect(p.atrasoMs + p.vidaMs).toBeLessThanOrEqual(DURACAO_CONFETE_MS)
  })
})

describe('posicaoParticulaEm', () => {
  const base: ParticulaConfete = {
    origemX: 100,
    origemY: 200,
    vx: 100,
    vy: -200,
    rotacaoInicial: 0.5,
    rotacaoVelocidade: 2,
    largura: 6,
    altura: 10,
    cor: '#c0c1ff',
    atrasoMs: 100,
    vidaMs: 800,
  }

  it('fica invisível antes do atraso e depois de morrer', () => {
    expect(posicaoParticulaEm(base, 50)).toBeNull()
    expect(posicaoParticulaEm(base, 900)).toBeNull()
    expect(posicaoParticulaEm(base, 900.01)).toBeNull()
  })

  it('aplica velocidade, gravidade e rotação ao longo do tempo', () => {
    expect(posicaoParticulaEm(base, 100)).toEqual({
      x: 100,
      y: 200,
      rotacao: 0.5,
      opacidade: 1,
    })

    // 500 ms após o atraso (t = 0,5 s): sobe e a gravidade já puxa de volta.
    const meio = posicaoParticulaEm(base, 600)!
    expect(meio.x).toBeCloseTo(150)
    expect(meio.y).toBeCloseTo(200 - 200 * 0.5 + 0.5 * 1500 * 0.25)
    expect(meio.rotacao).toBeCloseTo(1.5)
    expect(meio.opacidade).toBe(1)
  })

  it('desaparece suavemente no trecho final da vida', () => {
    const quaseFim = posicaoParticulaEm(base, 850)!
    expect(quaseFim.opacidade).toBeCloseTo(50 / 220)
    expect(quaseFim.opacidade).toBeLessThan(1)
    expect(quaseFim.opacidade).toBeGreaterThan(0)
  })
})
