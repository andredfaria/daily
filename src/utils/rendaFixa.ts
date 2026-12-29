import type { Indexador, TipoTitulo } from '../types'

export const TIPOS_TITULO: Array<{ value: TipoTitulo; label: string; icon: string; isento: boolean }> = [
  { value: 'cdb', label: 'CDB ou RDB', icon: 'account_balance', isento: false },
  { value: 'lci_lca', label: 'LCI ou LCA', icon: 'home_work', isento: true },
  { value: 'tesouro', label: 'Tesouro Direto', icon: 'flag', isento: false },
  { value: 'cri_cra', label: 'CRI ou CRA', icon: 'agriculture', isento: true },
  { value: 'debenture', label: 'Debênture', icon: 'factory', isento: false },
  { value: 'outro', label: 'Outro', icon: 'savings', isento: false },
]

export const rotuloTipoTitulo = (tipo: TipoTitulo): string => TIPOS_TITULO.find((t) => t.value === tipo)?.label ?? 'Renda fixa'

export const INDEXADORES: Array<{ value: Indexador; label: string; taxa: string; exemplo: string }> = [
  { value: 'cdi', label: '% do CDI', taxa: 'Percentual do CDI', exemplo: '110' },
  { value: 'pre', label: 'Prefixado', taxa: 'Taxa ao ano', exemplo: '12,5' },
  { value: 'ipca', label: 'IPCA +', taxa: 'Taxa ao ano acima do IPCA', exemplo: '6,2' },
  { value: 'selic', label: 'Selic +', taxa: 'Taxa ao ano acima da Selic', exemplo: '0,05' },
]

const numero = (v: number): string => v.toLocaleString('pt-BR', { maximumFractionDigits: 4 })

/** "110% do CDI", "IPCA + 6,2% ao ano". */
export function rotuloTaxa(indexador: Indexador, taxa: number): string {
  switch (indexador) {
    case 'cdi': return `${numero(taxa)}% do CDI`
    case 'pre': return `${numero(taxa)}% ao ano`
    case 'ipca': return taxa > 0 ? `IPCA + ${numero(taxa)}% ao ano` : 'IPCA'
    case 'selic': return taxa > 0 ? `Selic + ${numero(taxa)}% ao ano` : 'Selic'
  }
}
