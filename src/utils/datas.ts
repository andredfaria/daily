/** Datas em texto (AAAA-MM-DD e AAAA-MM) no relógio do aparelho. */

const doisDigitos = (n: number): string => String(n).padStart(2, '0')

export const hojeLocal = (): string => {
  const d = new Date()
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`
}

export const mesLocal = (): string => hojeLocal().slice(0, 7)

/** Soma (ou subtrai) meses de um AAAA-MM. */
export const somarMeses = (mes: string, n: number): string => {
  const [a, m] = mes.split('-').map(Number)
  const d = new Date(a, m - 1 + n, 1)
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}`
}

/** Soma (ou subtrai) dias de um AAAA-MM-DD. */
export const somarDias = (data: string, n: number): string => {
  const [a, m, d] = data.split('-').map(Number)
  const x = new Date(a, m - 1, d + n)
  return `${x.getFullYear()}-${doisDigitos(x.getMonth() + 1)}-${doisDigitos(x.getDate())}`
}

/** "08/01" de um AAAA-MM-DD. */
export const formatarDia = (data: string): string => `${data.slice(8, 10)}/${data.slice(5, 7)}`

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

export const diaDaSemana = (data: string): string => {
  const [a, m, d] = data.split('-').map(Number)
  return DIAS[new Date(a, m - 1, d).getDay()]
}

/** Título de um dia em lista: "Hoje", "Ontem", "Quinta, 24 de dezembro". */
export const tituloDoDia = (data: string, hoje: string = hojeLocal()): string => {
  if (data === hoje) return 'Hoje'
  if (data === somarDias(hoje, -1)) return 'Ontem'
  const [a, m, d] = data.split('-').map(Number)
  const nome = diaDaSemana(data)
  const ano = data.slice(0, 4) === hoje.slice(0, 4) ? '' : ` de ${a}`
  return `${nome[0].toUpperCase()}${nome.slice(1)}, ${d} de ${MESES[m - 1]}${ano}`
}
