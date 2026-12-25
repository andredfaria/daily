import client from './client'
import type { Medida } from '../utils/medidas'

export interface DadosMedida {
  name: string
  unit: string
  mode: Medida['mode']
  goal: number | null
}

export interface RegistroMedida {
  id: string
  value: number
  date: string
  source: 'app' | 'whatsapp'
}

/** Criar, editar e registrar devolvem a lista inteira, já com os totais do dia. */
export const metricsApi = {
  list: async (): Promise<Medida[]> => (await client.get<Medida[]>('/metrics')).data,
  create: async (d: DadosMedida): Promise<Medida[]> => (await client.post<Medida[]>('/metrics', d)).data,
  update: async (id: string, d: DadosMedida): Promise<Medida[]> => (await client.put<Medida[]>(`/metrics/${id}`, d)).data,
  delete: async (id: string): Promise<void> => { await client.delete(`/metrics/${id}`) },
  entries: async (id: string): Promise<RegistroMedida[]> => (await client.get<RegistroMedida[]>(`/metrics/${id}/entries`)).data,
  addEntry: async (id: string, value: number, date?: string): Promise<Medida[]> =>
    (await client.post<Medida[]>(`/metrics/${id}/entries`, { value, date })).data,
  deleteEntry: async (id: string): Promise<void> => { await client.delete(`/metrics/entries/${id}`) },
}
