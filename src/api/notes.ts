import client from './client'

export interface Nota {
  id: string
  text: string
  source: 'app' | 'whatsapp'
  created_at: string
  updated_at: string
}

export const notesApi = {
  list: async (q = '', offset = 0): Promise<{ notes: Nota[]; hasMore: boolean }> =>
    (await client.get('/notes', { params: { q: q || undefined, offset } })).data,
  create: async (text: string): Promise<Nota> => (await client.post<Nota>('/notes', { text })).data,
  update: async (id: string, text: string): Promise<Nota> => (await client.patch<Nota>(`/notes/${id}`, { text })).data,
  delete: async (id: string): Promise<void> => { await client.delete(`/notes/${id}`) },
}
