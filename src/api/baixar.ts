import client from './client'

/** Baixa um arquivo da API com a sessão da pessoa (um link direto não levaria). */
export async function baixar(url: string, nome: string): Promise<void> {
  const { data } = await client.get<Blob>(url, { responseType: 'blob' })
  const endereco = URL.createObjectURL(data)
  const a = document.createElement('a')
  a.href = endereco
  a.download = nome
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(endereco), 1000)
}
