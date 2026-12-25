import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import '@fontsource-variable/inter'
// A fonte de ícones é declarada no index.css a partir do subset em src/assets —
// o CSS do pacote traz a variável completa de 3,8 MB. Ver scripts/subset-icons.mjs.
import './index.css'

// App instalado (PWA): o service worker só mostra a tela de "sem internet".
// Em desenvolvimento ele atrapalharia o recarregamento do Vite.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('[pwa] service worker não registrado:', err))
  })
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
