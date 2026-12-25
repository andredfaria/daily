// Parte pura do lembrete do que falta no checklist: texto e validação da hora.

/** null = não há o que lembrar (tudo marcado ou dia sem metas). */
export function textoLembreteChecklist(nome: string, itens: string[], marcados: string[]): string | null {
  const feitos = new Set(marcados)
  const faltam = itens.filter((i) => !feitos.has(i))
  if (faltam.length === 0) return null
  return (
    `🌙 *${nome}*: ${faltam.length === 1 ? 'falta' : 'faltam'} ${faltam.length} de ${itens.length}\n\n` +
    faltam.map((i) => `◻️ ${i}`).join('\n') +
    `\n\nJá fez? Responda /marcar ${faltam[0]}`
  )
}

/**
 * Hora do lembrete: vazio desliga. Precisa ser depois do envio do checklist —
 * antes dele não existe o que faltar, e o lembrete nunca sairia.
 */
export function validarHoraLembrete(hora: unknown, horaDoEnvio: number): { hora: number | null } | { erro: string } {
  if (hora === null || hora === undefined || hora === '') return { hora: null }
  if (typeof hora !== 'number' || !Number.isInteger(hora) || hora < 0 || hora > 23) {
    return { erro: 'A hora do lembrete deve ser um inteiro entre 0 e 23.' }
  }
  if (hora <= horaDoEnvio) return { erro: 'O lembrete precisa ser depois da hora de envio do checklist.' }
  return { hora }
}
