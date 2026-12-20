/**
 * Física simples (e testável) do confete de pagamento. O componente
 * components/ui/Confetti.tsx só desenha o que estas funções calculam.
 */

export interface OrigemConfete {
  x: number
  y: number
}

export interface ParticulaConfete {
  origemX: number
  origemY: number
  vx: number
  vy: number
  rotacaoInicial: number
  rotacaoVelocidade: number
  largura: number
  altura: number
  cor: string
  atrasoMs: number
  vidaMs: number
}

export interface EstadoParticulaConfete {
  x: number
  y: number
  rotacao: number
  opacidade: number
}

/** Duração total da animação (do primeiro ao último frame). */
export const DURACAO_CONFETE_MS = 1000
/** Gravidade em px/s², puxando os papeis para baixo depois do estouro. */
export const GRAVIDADE_CONFETE = 1500
/** Cores do tema: primária, terciária, secundária, aviso e erro suave. */
export const CORES_CONFETE = ['#c0c1ff', '#4ae176', '#b7c8e1', '#facc15', '#ffb4ab'] as const

const FADE_FINAL_MS = 220

/**
 * Estoura partículas a partir do ponto clicado, mirando para cima e para os
 * lados. `aleatorio` é injetável para os testes serem determinísticos.
 */
export const gerarParticulasConfete = (
  origem: OrigemConfete,
  quantidade = 36,
  aleatorio: () => number = Math.random,
): ParticulaConfete[] => {
  const total = Math.max(0, Math.floor(quantidade))
  const particulas: ParticulaConfete[] = []

  for (let i = 0; i < total; i += 1) {
    const angulo = -Math.PI / 2 + (aleatorio() - 0.5) * Math.PI * 1.2
    const velocidade = 220 + aleatorio() * 300
    const atrasoMs = Math.round(aleatorio() * 70)
    const vidaMs = Math.min(
      DURACAO_CONFETE_MS,
      720 + Math.round(aleatorio() * 200),
    )
    const indiceCor = Math.min(
      CORES_CONFETE.length - 1,
      Math.floor(aleatorio() * CORES_CONFETE.length),
    )

    particulas.push({
      origemX: origem.x,
      origemY: origem.y,
      vx: Math.cos(angulo) * velocidade,
      vy: Math.sin(angulo) * velocidade,
      rotacaoInicial: aleatorio() * Math.PI * 2,
      rotacaoVelocidade: (aleatorio() - 0.5) * 14,
      largura: 5 + aleatorio() * 4,
      altura: 8 + aleatorio() * 5,
      cor: CORES_CONFETE[indiceCor],
      atrasoMs,
      vidaMs,
    })
  }

  return particulas
}

/**
 * Posição/rotação/opacidade da partícula no instante `tempoMs` desde o início
 * da animação. Retorna `null` antes do atraso ou depois de morrer.
 */
export const posicaoParticulaEm = (
  particula: ParticulaConfete,
  tempoMs: number,
): EstadoParticulaConfete | null => {
  const tempoLocal = tempoMs - particula.atrasoMs
  if (tempoLocal < 0 || tempoLocal >= particula.vidaMs) return null

  const t = tempoLocal / 1000
  const restante = particula.vidaMs - tempoLocal

  return {
    x: particula.origemX + particula.vx * t,
    y: particula.origemY + particula.vy * t + 0.5 * GRAVIDADE_CONFETE * t * t,
    rotacao: particula.rotacaoInicial + particula.rotacaoVelocidade * t,
    opacidade: restante >= FADE_FINAL_MS ? 1 : Math.max(0, restante / FADE_FINAL_MS),
  }
}
