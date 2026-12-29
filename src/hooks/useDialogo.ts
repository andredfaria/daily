import { useEffect, useRef } from 'react'

const FOCAVEIS =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'

/**
 * Comportamento de janela modal: Esc fecha, a página de trás não rola, o Tab
 * circula dentro do painel e o foco volta para quem abriu. Devolve a ref do painel.
 */
export function useDialogo<T extends HTMLElement>(aberto: boolean, onFechar: () => void) {
  const painel = useRef<T>(null)
  const quemAbriu = useRef<Element | null>(null)
  const fechar = useRef(onFechar)
  fechar.current = onFechar

  // Lido na renderização: um campo com autoFocus dentro do painel recebe o foco
  // antes do efeito rodar, e aí já não daria para saber quem abriu.
  if (aberto && !quemAbriu.current) quemAbriu.current = document.activeElement

  useEffect(() => {
    if (!aberto) return
    const el = painel.current
    if (el && !el.contains(document.activeElement)) el.querySelector<HTMLElement>(FOCAVEIS)?.focus()

    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return fechar.current()
      if (e.key !== 'Tab' || !el) return
      const focaveis = [...el.querySelectorAll<HTMLElement>(FOCAVEIS)].filter((f) => f.offsetParent !== null)
      if (focaveis.length === 0) return
      const primeiro = focaveis[0]
      const ultimo = focaveis[focaveis.length - 1]
      const fora = !el.contains(document.activeElement)
      if (e.shiftKey && (fora || document.activeElement === primeiro)) {
        e.preventDefault()
        ultimo.focus()
      } else if (!e.shiftKey && (fora || document.activeElement === ultimo)) {
        e.preventDefault()
        primeiro.focus()
      }
    }

    const rolagem = document.body.style.overflow
    document.addEventListener('keydown', aoTeclar)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', aoTeclar)
      document.body.style.overflow = rolagem
      if (quemAbriu.current instanceof HTMLElement) quemAbriu.current.focus()
      quemAbriu.current = null
    }
  }, [aberto])

  return painel
}
