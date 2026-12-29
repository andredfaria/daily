import client from './client'
import type { LinhaDoTempo, NotaDiario } from '../types'

export const diarioApi = {
  /** Os dias com registro até `ate` (hoje, se omitido); `proximo` é o `ate` da página seguinte. */
  linha: async (ate?: string): Promise<LinhaDoTempo> => (await client.get<LinhaDoTempo>('/diario', { params: { ate } })).data,
  notas: async (busca: string): Promise<Array<NotaDiario & { data: string }>> =>
    (await client.get<Array<NotaDiario & { data: string }>>('/diario/notas', { params: { busca } })).data,
  /** `em` só para o Desfazer: quando a nota tinha sido escrita. */
  criar: async (texto: string, data: string, em?: string): Promise<void> => { await client.post('/diario/notas', { texto, data, em }) },
  editar: async (id: string, texto: string, data: string): Promise<void> => { await client.put(`/diario/notas/${id}`, { texto, data }) },
  apagar: async (id: string): Promise<void> => { await client.delete(`/diario/notas/${id}`) },
}
