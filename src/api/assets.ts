import client from './client'
import type { Asset, AssetKind, AssetWithQuote, AssetHistoryResponse, AssetBenchmarkResponse } from '../types'

export interface CreateAssetPayload {
  ticker: string
  kind: AssetKind
  quantity?: number
  avg_price?: number
  target_price?: number | null
  stop_price?: number | null
  /** Desde quando a posição informada vale (AAAA-MM-DD); sem ela, hoje. */
  since?: string
}

// Ticker e tipo entram aqui: o backend aceita renomear o ativo no lugar de
// obrigar a apagar e recadastrar, o que jogaria fora o histórico de snapshots.
export interface UpdateAssetPayload extends Partial<CreateAssetPayload> {
  is_active?: boolean
}

export const assetsApi = {
  list: async (): Promise<AssetWithQuote[]> => {
    const res = await client.get<AssetWithQuote[]>('/assets')
    return res.data
  },

  history: async (days = 90): Promise<AssetHistoryResponse> => {
    const res = await client.get<AssetHistoryResponse>('/assets/history', { params: { days } })
    return res.data
  },

  benchmark: async (days = 90): Promise<AssetBenchmarkResponse> => {
    const res = await client.get<AssetBenchmarkResponse>('/assets/benchmark', { params: { days } })
    return res.data
  },

  create: async (payload: CreateAssetPayload): Promise<Asset> => {
    const res = await client.post<Asset>('/assets', payload)
    return res.data
  },

  update: async (id: string, payload: UpdateAssetPayload): Promise<Asset> => {
    const res = await client.patch<Asset>(`/assets/${id}`, payload)
    return res.data
  },

  rearm: async (id: string): Promise<Asset> => {
    const res = await client.post<Asset>(`/assets/${id}/rearm`)
    return res.data
  },

  /** Vendas e proventos ficam no relatório de imposto, a menos de `apagarHistorico`. */
  delete: async (id: string, apagarHistorico = false): Promise<void> => {
    await client.delete(`/assets/${id}`, { params: apagarHistorico ? { historico: 'apagar' } : undefined })
  },
}
