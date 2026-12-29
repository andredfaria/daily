/** Instalação do app na tela de início (PWA). */

/** Evento do Chrome, do Edge e do Android que abre a instalação a partir de um botão do app. */
interface EventoDeInstalacao extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export type FormaDeInstalar = 'instalado' | 'botao' | 'iphone' | 'nenhuma'

export function formaDeInstalar(aparelho: { userAgent: string; toques: number; instalado: boolean; temEvento: boolean }): FormaDeInstalar {
  if (aparelho.instalado) return 'instalado'
  if (aparelho.temEvento) return 'botao'
  // O iPad se apresenta como Mac; a tela de toque entrega.
  const ios = /iPhone|iPad|iPod/.test(aparelho.userAgent) || (/Macintosh/.test(aparelho.userAgent) && aparelho.toques > 1)
  return ios ? 'iphone' : 'nenhuma'
}

let evento: EventoDeInstalacao | null = null
let instalado = false
const ouvintes = new Set<() => void>()
const avisar = (): void => ouvintes.forEach((f) => f())

/** Chamado uma vez, antes do React: o navegador dispara o evento cedo e não repete. */
export function ouvirInstalacao(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    evento = e as EventoDeInstalacao
    avisar()
  })
  window.addEventListener('appinstalled', () => {
    evento = null
    instalado = true
    avisar()
  })
}

export const assinarInstalacao = (f: () => void): (() => void) => {
  ouvintes.add(f)
  return () => { ouvintes.delete(f) }
}

export const formaAtual = (): FormaDeInstalar => formaDeInstalar({
  userAgent: navigator.userAgent,
  toques: navigator.maxTouchPoints,
  instalado: instalado || window.matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone,
  temEvento: evento !== null,
})

/** Abre a janela de instalação do navegador. Cada evento serve uma vez só. */
export async function instalar(): Promise<boolean> {
  if (!evento) return false
  const atual = evento
  evento = null
  await atual.prompt()
  const { outcome } = await atual.userChoice
  avisar()
  return outcome === 'accepted'
}
