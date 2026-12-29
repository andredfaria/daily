import { useSyncExternalStore } from 'react'

const assinar = (avisar: () => void): (() => void) => {
  window.addEventListener('online', avisar)
  window.addEventListener('offline', avisar)
  return () => {
    window.removeEventListener('online', avisar)
    window.removeEventListener('offline', avisar)
  }
}

/** false quando o aparelho está sem rede nenhuma. */
export const useOnline = (): boolean => useSyncExternalStore(assinar, () => navigator.onLine)
