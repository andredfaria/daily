import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { ouvirInstalacao } from './utils/instalacao'
import '@fontsource-variable/inter'
// A fonte de ícones é declarada no index.css a partir do subset em src/assets —
// o CSS do pacote traz a variável completa de 3,8 MB. Ver scripts/subset-icons.mjs.
import './index.css'

ouvirInstalacao()

// Só no build: em desenvolvimento o cache esconderia as mudanças. Fonte em src/sw.js.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.error('Service worker:', err))
  })
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
