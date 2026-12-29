import type {
  AlocacaoAlvo, Indexador, OperacoesAtivoResponse, ProventosResponse, RelatorioIr, RendaFixaResponse, TipoOperacao, TipoProvento, TipoTitulo,
} from '../types'
import { baixar } from './baixar'
import client from './client'

export interface DadosOperacao {
  tipo: TipoOperacao
  data: string
  quantidade: number
  preco: number
  custos: number
}

export interface DadosProvento {
  /** Sem ele, na edição, continua o ativo de antes. */
  ativo?: string
  tipo: TipoProvento
  data: string
  valor: number
}

export interface DadosTitulo {
  nome: string
  tipo: TipoTitulo
  indexador: Indexador
  taxa: number
  valor: number
  inicio: string
  vencimento: string | null
  isento: boolean
}

export interface DadosResgate {
  data: string
  valor: number
  /** Encerra o título; sem isso, só a parte do valor sai. */
  tudo: boolean
}

const base = '/investimentos'

export const investimentosApi = {
  operacoes: async (ativo: string): Promise<OperacoesAtivoResponse> =>
    (await client.get<OperacoesAtivoResponse>(`${base}/operacoes`, { params: { ativo } })).data,
  criarOperacao: async (ativo: string, dados: DadosOperacao): Promise<void> => {
    await client.post(`${base}/operacoes`, { ativo, ...dados })
  },
  editarOperacao: async (id: string, dados: DadosOperacao): Promise<void> => { await client.put(`${base}/operacoes/${id}`, dados) },
  apagarOperacao: async (id: string): Promise<void> => { await client.delete(`${base}/operacoes/${id}`) },

  proventos: async (ano: number): Promise<ProventosResponse> =>
    (await client.get<ProventosResponse>(`${base}/proventos`, { params: { ano } })).data,
  criarProvento: async (dados: DadosProvento): Promise<void> => { await client.post(`${base}/proventos`, dados) },
  editarProvento: async (id: string, dados: DadosProvento): Promise<void> => { await client.put(`${base}/proventos/${id}`, dados) },
  apagarProvento: async (id: string): Promise<void> => { await client.delete(`${base}/proventos/${id}`) },

  rendaFixa: async (): Promise<RendaFixaResponse> => (await client.get<RendaFixaResponse>(`${base}/renda-fixa`)).data,
  criarTitulo: async (dados: DadosTitulo): Promise<RendaFixaResponse> =>
    (await client.post<RendaFixaResponse>(`${base}/renda-fixa`, dados)).data,
  editarTitulo: async (id: string, dados: DadosTitulo): Promise<RendaFixaResponse> =>
    (await client.put<RendaFixaResponse>(`${base}/renda-fixa/${id}`, dados)).data,
  apagarTitulo: async (id: string): Promise<RendaFixaResponse> =>
    (await client.delete<RendaFixaResponse>(`${base}/renda-fixa/${id}`)).data,
  resgatar: async (id: string, dados: DadosResgate): Promise<RendaFixaResponse> =>
    (await client.post<RendaFixaResponse>(`${base}/renda-fixa/${id}/resgate`, dados)).data,
  desfazerResgate: async (id: string): Promise<RendaFixaResponse> =>
    (await client.delete<RendaFixaResponse>(`${base}/renda-fixa/${id}/resgate`)).data,

  alocacao: async (): Promise<AlocacaoAlvo> => (await client.get<AlocacaoAlvo>(`${base}/alocacao`)).data,
  definirAlocacao: async (alvo: AlocacaoAlvo): Promise<AlocacaoAlvo> => (await client.put<AlocacaoAlvo>(`${base}/alocacao`, alvo)).data,

  ir: async (ano: number): Promise<RelatorioIr> => (await client.get<RelatorioIr>(`${base}/ir`, { params: { ano } })).data,
  baixarIr: (ano: number): Promise<void> => baixar(`${base}/ir/csv?ano=${ano}`, `rotina-ir-${ano}.csv`),
}
