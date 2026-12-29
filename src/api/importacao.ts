import client from './client'
import type { ImportacaoRecente, LinhaExtrato, PreviaExtrato } from '../types'

const base = '/expenses/importar'

export const importacaoApi = {
  /** Não grava nada. `positivoEhGasto` troca o palpite do sinal. */
  previa: async (conteudo: string, positivoEhGasto?: boolean): Promise<PreviaExtrato> =>
    (await client.post<PreviaExtrato>(`${base}/previa`, { conteudo, positivoEhGasto })).data,

  importar: async (linhas: LinhaExtrato[]): Promise<{ lote: string; gastos: number; receitas: number }> => {
    const corpo = ({ ref, data, descricao, valor }: LinhaExtrato) => ({ ref, data, descricao, valor })
    const res = await client.post(base, {
      gastos: linhas.filter((l) => l.tipo === 'gasto').map((l) => ({ ...corpo(l), categoria: l.categoria })),
      receitas: linhas.filter((l) => l.tipo === 'receita').map(corpo),
    })
    return res.data
  },

  recentes: async (): Promise<ImportacaoRecente[]> => (await client.get<ImportacaoRecente[]>(`${base}/recentes`)).data,

  desfazer: async (lote: string): Promise<void> => {
    await client.delete(`${base}/${lote}`)
  },
}
