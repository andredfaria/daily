import client from './client'
import type { Grupo } from '../types'

/** Grupo que divide contas. Compartilhar cada conta é em billsApi.update({ shared }). */
export const grupoApi = {
  ver: async (): Promise<Grupo | null> => (await client.get<Grupo | null>('/grupo')).data,
  /** Devolve o código do link, que não aparece de novo. Um convite novo derruba o anterior. */
  convidar: async (): Promise<string> => (await client.post<{ codigo: string }>('/grupo/convite')).data.codigo,
  cancelarConvite: () => client.delete('/grupo/convite'),
  /** Primeiro nome de quem já está no grupo do convite. */
  lerConvite: async (codigo: string): Promise<string[]> =>
    (await client.get<{ pessoas: string[] }>(`/grupo/convite/${encodeURIComponent(codigo)}`)).data.pessoas,
  entrar: (codigo: string) => client.post('/grupo/entrar', { codigo }),
  /** Com o próprio id, sai do grupo. */
  tirar: (id: string) => client.delete(`/grupo/pessoas/${id}`),
}
