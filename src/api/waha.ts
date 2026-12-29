import client from './client'
import type { StatusWhatsapp } from '../types'

export const wahaApi = {
  // Status da sessão WAHA. Considera conectado quando status === 'WORKING'.
  getStatus: async (): Promise<StatusWhatsapp> => {
    const res = await client.get<Partial<StatusWhatsapp>>('/waha/status')
    return { ...res.data, connected: res.data?.connected ?? false }
  },
  // Envia uma mensagem de teste para o número do usuário autenticado.
  sendTest: async (): Promise<{ ok: boolean; error?: string }> => {
    const res = await client.post<{ success: boolean; error?: string }>('/waha/test-message', {})
    return { ok: res.data?.success ?? false, error: res.data?.error }
  },
}

export default wahaApi
