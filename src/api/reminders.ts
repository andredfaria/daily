import client from './client'

export type Recorrencia = 'once' | 'daily' | 'weekdays' | 'weekly' | 'monthly'

export interface DadosLembrete {
  text: string
  recurrence: Recorrencia
  /** YYYY-MM-DD, só no 'once'. */
  date?: string
  /** Semanal: 0=domingo a 6. Mensal: 1 a 31. */
  day?: number
  /** HH:MM, em São Paulo. */
  time: string
}

export interface LembreteLivre {
  id: string
  text: string
  recurrence: Recorrencia
  day: number | null
  /** Próxima data em que sai. */
  date: string
  time: string
  /** "amanhã, 26/12 às 15:00", pronto para mostrar. */
  label: string
  source: 'app' | 'whatsapp'
  /** Não pôde ser enviado; reagendar tenta de novo. */
  failed: boolean
}

export const remindersApi = {
  list: async (): Promise<LembreteLivre[]> => (await client.get<LembreteLivre[]>('/reminders')).data,
  create: async (d: DadosLembrete): Promise<LembreteLivre> => (await client.post<LembreteLivre>('/reminders', d)).data,
  update: async (id: string, d: DadosLembrete): Promise<LembreteLivre> => (await client.put<LembreteLivre>(`/reminders/${id}`, d)).data,
  delete: async (id: string): Promise<void> => { await client.delete(`/reminders/${id}`) },
}
