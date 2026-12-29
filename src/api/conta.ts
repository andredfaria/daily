import client from './client'
import { baixar } from './baixar'
import type { SituacaoAssistente } from '../types'
import { hojeLocal } from '../utils/datas'

/** A conta da pessoa: assistente, número, cópia dos dados e exclusão. */
export const contaApi = {
  verAssistente: async (): Promise<SituacaoAssistente> => (await client.get('/users/me/assistente')).data,
  ligarAssistente: async (ligado: boolean): Promise<SituacaoAssistente> => (await client.put('/users/me/assistente', { ligado })).data,
  pedirTrocaDeNumero: (numero: string) => client.post('/users/me/numero', { numero }),
  confirmarNumero: async (numero: string, codigo: string): Promise<string> =>
    (await client.post<{ whatsapp_number: string }>('/users/me/numero/confirmar', { numero, codigo })).data.whatsapp_number,
  baixarBackup: () => baixar('/users/me/exportar', `rotina-backup-${hojeLocal()}.json`),
  baixarPlanilha: (conjunto: string) => baixar(`/users/me/exportar/${conjunto}`, `rotina-${conjunto}-${hojeLocal()}.csv`),
  apagar: (confirmacao: string) => client.delete('/users/me', { data: { confirmacao } }),
}
