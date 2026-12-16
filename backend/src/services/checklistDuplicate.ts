// Nome da cópia de um checklist. Módulo puro, sem banco, para os testes
// rodarem sem abrir o pool do MySQL.

const LIMITE_NOME = 100
const NOME_PADRAO = 'Checklist Diário'

const normalizar = (nome: string): string => nome.trim().toLocaleLowerCase('pt-BR')

function montarNome(base: string, sufixo: string): string {
  const espaco = LIMITE_NOME - sufixo.length
  return `${base.slice(0, Math.max(1, espaco)).trimEnd()}${sufixo}`
}

/**
 * Sugere "Nome (cópia)" e, se já existir, "Nome (cópia 2)", "(cópia 3)"...
 * A comparação ignora maiúsculas/minúsculas e espaços nas pontas, e o
 * resultado sempre cabe no VARCHAR(100) de checklists.name.
 */
export function nomeDaCopia(nome: unknown, nomesExistentes: string[]): string {
  const bruto = typeof nome === 'string' ? nome.trim().slice(0, LIMITE_NOME) : ''
  const base = bruto || NOME_PADRAO
  const existentes = new Set(nomesExistentes.filter((n) => typeof n === 'string').map(normalizar))

  let numero = 1
  while (true) {
    const sufixo = numero === 1 ? ' (cópia)' : ` (cópia ${numero})`
    const candidato = montarNome(base, sufixo)
    if (!existentes.has(normalizar(candidato))) return candidato
    numero += 1
  }
}
