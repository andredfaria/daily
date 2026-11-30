import { useState } from 'react'
import { checklistsApi } from '../api/checklists'
import { useToast } from '../context/ToastContext'
import { mensagemRetomada } from '../utils/retomarChecklist'
import type { Checklist } from '../types'

// Retomada de checklist pausado, usada no card, na lista e na Home.
// onRetomado recarrega a tela que chamou.
export function useRetomarChecklist(onRetomado: () => void | Promise<void>) {
  const [retomandoId, setRetomandoId] = useState<string | null>(null)
  const toast = useToast()

  const retomar = async (c: Pick<Checklist, 'id' | 'name'>, enviarAgora: boolean) => {
    if (retomandoId) return
    setRetomandoId(c.id)
    try {
      const resultado = await checklistsApi.resume(c.id, enviarAgora)
      const { tipo, texto } = mensagemRetomada(c.name, enviarAgora, resultado)
      toast[tipo](texto)
      await onRetomado()
    } catch {
      toast.error('Não foi possível retomar o checklist.')
    } finally {
      setRetomandoId(null)
    }
  }

  return { retomar, retomandoId }
}
