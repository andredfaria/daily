/** CSV para o Excel brasileiro: ponto e vírgula, vírgula decimal, CRLF e BOM. */
export type CelulaCsv = string | number | null

export function celulaCsv(v: CelulaCsv): string {
  if (v === null) return ''
  if (typeof v === 'number') return String(v).replace('.', ',')
  // Texto que começa como fórmula viraria cálculo ao abrir na planilha.
  const seguro = /^[=+\-@\t]/.test(v) ? `'${v}` : v
  return /[";\r\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro
}

export const linhaCsv = (...celulas: CelulaCsv[]): string => celulas.map(celulaCsv).join(';')

export const arquivoCsv = (linhas: string[]): string => '\uFEFF' + linhas.join('\r\n') + '\r\n'
