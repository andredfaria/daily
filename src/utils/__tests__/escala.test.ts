import { describe, expect, it } from 'vitest'

// Classe fora da escala do tailwind.config.ts não dá erro: só não gera CSS, e o
// espaço ou o tamanho some da tela. Este teste acusa o arquivo e a classe.
const fontes = import.meta.glob('/src/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

const ESPACO = /(?<![\w/.[-])-?(?:p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y|space-x|space-y)-(\d+(?:\.\d+)?)(?![\w./%])/g
const TEXTO = /(?<![\w-])(?:text-(?:lg|2xl|[4-9]xl|\[\d+(?:px|rem)\])|font-(?:mono|bold|extrabold|light))(?![\w-])/g

const achar = (regra: (codigo: string) => string[]) =>
  Object.entries(fontes).flatMap(([arquivo, codigo]) => regra(codigo).map((classe) => `${arquivo}: ${classe}`))

describe('escalas do design system', () => {
  it('lê os arquivos do app', () => {
    expect(Object.keys(fontes).length).toBeGreaterThan(50)
  })

  it('espaço só em 4, 8, 16, 24 e 32px', () => {
    expect(achar((c) => [...c.matchAll(ESPACO)].filter((m) => !['0', '1', '2', '4', '6', '8'].includes(m[1])).map((m) => m[0]))).toEqual([])
  })

  it('texto só nos cinco tamanhos, numa família e até o peso 600', () => {
    expect(achar((c) => c.match(TEXTO) ?? [])).toEqual([])
  })
})
