import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'

/** Botão Sair: a sessão só acaba quando o servidor confirma. */
export function useSair(): { sair: () => Promise<void>; saindo: boolean } {
  const { logout } = useAuth()
  const { error } = useToast()
  const [saindo, setSaindo] = useState(false)

  const sair = async () => {
    setSaindo(true)
    try {
      await logout()
    } catch {
      error('Não foi possível sair agora. Confira a conexão e tente de novo.')
      setSaindo(false)
    }
  }
  return { sair, saindo }
}
