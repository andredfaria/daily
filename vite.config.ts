import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Gera o dist/sw.js a partir de src/sw.js com a lista de arquivos do build. Os
 * nomes têm hash, então a lista muda a cada versão e o cache troca sozinho.
 */
function serviceWorker(): Plugin {
  return {
    name: 'rotina-service-worker',
    apply: 'build',
    generateBundle(_opcoes, bundle) {
      const arquivos = Object.keys(bundle)
        .filter((nome) => nome.startsWith('assets/'))
        // Alfabetos que o app não usa: o navegador só baixaria se aparecessem no texto.
        .filter((nome) => !/-(cyrillic|greek|vietnamese)/.test(nome))
        .map((nome) => `/${nome}`)
        .sort()
      const versao = createHash('sha256').update(arquivos.join()).digest('hex').slice(0, 12)
      const fonte = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8')
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: fonte.replace('__VERSAO__', versao).replace("'__ARQUIVOS__'", arquivos.map((a) => JSON.stringify(a)).join(', ')),
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
})
