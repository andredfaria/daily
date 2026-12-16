import client from './client'

export interface TokenAtalho {
  id: string
  name: string
  token_inicio: string
  created_at: string
  last_used_at: string | null
}

export const atalhoApi = {
  list: () => client.get<TokenAtalho[]>('/integracoes/atalho'),
  create: (name?: string) => client.post<{ id: string; name: string; token: string }>('/integracoes/atalho', { name }),
  revoke: (id: string) => client.delete(`/integracoes/atalho/${id}`),
}
