import client from './client'
import type { ListaLembretes, RepeticaoLembrete } from '../types'

export interface DadosLembrete {
  texto: string
  /** Dia do envio; na repetição, a partir de quando vale. */
  data: string
  hora: string
  repeticao: RepeticaoLembrete
}

/** Toda gravação devolve a lista já atualizada. */
export const lembretesApi = {
  listar: async (): Promise<ListaLembretes> => (await client.get<ListaLembretes>('/lembretes')).data,
  criar: async (d: DadosLembrete): Promise<ListaLembretes> => (await client.post<ListaLembretes>('/lembretes', d)).data,
  editar: async (id: string, d: DadosLembrete): Promise<ListaLembretes> => (await client.put<ListaLembretes>(`/lembretes/${id}`, d)).data,
  apagar: async (id: string): Promise<ListaLembretes> => (await client.delete<ListaLembretes>(`/lembretes/${id}`)).data,
}
