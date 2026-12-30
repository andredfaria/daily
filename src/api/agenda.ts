import client from './client'

export interface LinkAgenda {
  show_amount: boolean
  created_at: string
  last_used_at: string | null
}

export const agendaApi = {
  get: async (): Promise<LinkAgenda | null> => (await client.get<{ feed: LinkAgenda | null }>('/integracoes/agenda')).data.feed,
  /** Gera um link novo e derruba o anterior. O caminho só vem aqui. */
  create: async (): Promise<{ path: string; feed: LinkAgenda }> => (await client.post('/integracoes/agenda')).data,
  mostrarValor: async (show_amount: boolean): Promise<LinkAgenda> =>
    (await client.patch<{ feed: LinkAgenda }>('/integracoes/agenda', { show_amount })).data.feed,
  revoke: async (): Promise<void> => { await client.delete('/integracoes/agenda') },
}
