/**
 * Roda `fn` para cada item com no máximo `limite` ao mesmo tempo. O tick
 * percorria os usuários em fila: um WAHA lento (timeout de 10s) atrasava todo
 * mundo que vinha depois. Erro de um item não para os outros — quem chama
 * recebe a lista do que falhou.
 */
export async function emParalelo<T>(
  itens: readonly T[],
  limite: number,
  fn: (item: T) => Promise<void>,
): Promise<Array<{ item: T; erro: any }>> {
  const falhas: Array<{ item: T; erro: any }> = []
  let proximo = 0

  const trabalhador = async (): Promise<void> => {
    while (proximo < itens.length) {
      const item = itens[proximo++]
      try {
        await fn(item)
      } catch (erro) {
        falhas.push({ item, erro })
      }
    }
  }

  const n = Math.max(1, Math.min(Math.floor(limite) || 1, itens.length))
  await Promise.all(Array.from({ length: n }, trabalhador))
  return falhas
}

/** Agrupa preservando a ordem: os itens de um mesmo grupo continuam em sequência. */
export function agruparPor<T>(itens: readonly T[], chave: (item: T) => string): T[][] {
  const grupos = new Map<string, T[]>()
  for (const item of itens) {
    const k = chave(item)
    const grupo = grupos.get(k)
    if (grupo) grupo.push(item)
    else grupos.set(k, [item])
  }
  return [...grupos.values()]
}
