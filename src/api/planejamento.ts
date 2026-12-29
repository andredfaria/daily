import client from './client'
import type { AssinaturasResponse, MetaEconomia, OrcamentoCategoria, SaldoDoMes, TipoReceita } from '../types'

export interface DadosReceita {
  name: string
  amount: number
  kind: TipoReceita
  received_on: string
}

export interface DadosEconomia {
  name: string
  icon: string
  target_amount: number
  target_date: string | null
}

export interface DadosDeposito {
  amount: number
  retirada: boolean
  deposited_on: string
  note: string | null
}

const base = '/planejamento'

export const planejamentoApi = {
  saldo: async (mes: string): Promise<SaldoDoMes> =>
    (await client.get<SaldoDoMes>(`${base}/saldo`, { params: { mes } })).data,

  criarReceita: async (dados: DadosReceita): Promise<void> => {
    await client.post(`${base}/receitas`, dados)
  },
  /** Na mensal, a mudança vale de `mes` em diante. */
  editarReceita: async (id: string, mes: string, dados: DadosReceita): Promise<void> => {
    await client.patch(`${base}/receitas/${id}`, dados, { params: { mes } })
  },
  /** A mensal deixa de valer em `mes`; os meses anteriores ficam como estavam. */
  apagarReceita: async (id: string, mes: string): Promise<void> => {
    await client.delete(`${base}/receitas/${id}`, { params: { mes } })
  },

  economias: async (): Promise<MetaEconomia[]> => (await client.get<MetaEconomia[]>(`${base}/economias`)).data,
  criarEconomia: async (dados: DadosEconomia): Promise<void> => { await client.post(`${base}/economias`, dados) },
  editarEconomia: async (id: string, dados: DadosEconomia): Promise<void> => {
    await client.patch(`${base}/economias/${id}`, dados)
  },
  apagarEconomia: async (id: string): Promise<void> => { await client.delete(`${base}/economias/${id}`) },
  depositar: async (id: string, dados: DadosDeposito): Promise<void> => {
    await client.post(`${base}/economias/${id}/depositos`, dados)
  },
  apagarDeposito: async (id: string, depositoId: string): Promise<void> => {
    await client.delete(`${base}/economias/${id}/depositos/${depositoId}`)
  },

  assinaturas: async (): Promise<AssinaturasResponse> =>
    (await client.get<AssinaturasResponse>(`${base}/assinaturas`)).data,
  ignorarAssinatura: async (chave: string, ignorar: boolean): Promise<AssinaturasResponse> =>
    (await client.put<AssinaturasResponse>(`${base}/assinaturas/ignorar`, { chave, ignorar })).data,

  orcamentos: async (mes: string): Promise<OrcamentoCategoria[]> =>
    (await client.get<OrcamentoCategoria[]>(`${base}/orcamentos`, { params: { mes } })).data,
  /** null tira o limite. */
  definirOrcamento: async (categoria: string, amount: number | null): Promise<void> => {
    await client.put(`${base}/orcamentos/${encodeURIComponent(categoria)}`, { amount })
  },
}
