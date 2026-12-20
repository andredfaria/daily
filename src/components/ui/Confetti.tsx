import React, { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import {
  DURACAO_CONFETE_MS,
  gerarParticulasConfete,
  posicaoParticulaEm,
} from '../../utils/confete'

interface ConfettiProps {
  /** Ponto de origem em coordenadas de viewport (ex.: onde o botão foi clicado). */
  x: number
  y: number
  /** Chamado uma vez ao terminar a animação (ou ao pulá-la por reduced motion). */
  onFinish?: () => void
}

/**
 * Confete leve em canvas, sem dependências. Vai por portal para o <body> e
 * fica por cima da página sem interceptar cliques; o pai deve montá-lo com
 * `key` nova a cada disparo, para a animação sobreviver ao card desaparecer.
 */
const Confetti: React.FC<ConfettiProps> = ({ x, y, onFinish }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const onFinishRef = useRef(onFinish)
  onFinishRef.current = onFinish

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) {
      onFinishRef.current?.()
      return
    }

    // Com menos movimento, a confirmação fica só no selo e no toast.
    const semMovimento =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (semMovimento) {
      onFinishRef.current?.()
      return
    }

    const particulas = gerarParticulasConfete({ x, y })
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    let raf = 0
    let finalizado = false
    let inicio: number | null = null

    const redimensionar = () => {
      canvas.width = Math.floor(window.innerWidth * dpr)
      canvas.height = Math.floor(window.innerHeight * dpr)
      canvas.style.width = `${window.innerWidth}px`
      canvas.style.height = `${window.innerHeight}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    redimensionar()
    window.addEventListener('resize', redimensionar)

    const finalizar = () => {
      if (finalizado) return
      finalizado = true
      onFinishRef.current?.()
    }

    const desenhar = (agora: number) => {
      if (inicio === null) inicio = agora
      const decorrido = agora - inicio
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight)

      let temParticulaVisivel = false
      for (const particula of particulas) {
        const estado = posicaoParticulaEm(particula, decorrido)
        if (!estado) continue
        temParticulaVisivel = true

        ctx.save()
        ctx.globalAlpha = estado.opacidade
        ctx.translate(estado.x, estado.y)
        ctx.rotate(estado.rotacao)
        ctx.fillStyle = particula.cor
        ctx.fillRect(
          -particula.largura / 2,
          -particula.altura / 2,
          particula.largura,
          particula.altura,
        )
        ctx.restore()
      }

      if (temParticulaVisivel && decorrido < DURACAO_CONFETE_MS) {
        raf = requestAnimationFrame(desenhar)
      } else {
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight)
        finalizar()
      }
    }
    raf = requestAnimationFrame(desenhar)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', redimensionar)
    }
  }, [x, y])

  if (typeof document === 'undefined') return null

  return createPortal(
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-[70] pointer-events-none"
    />,
    document.body,
  )
}

export default Confetti
