/**
 * Service worker do Rotina: abre o app mesmo com a rede ruim ou fora do ar.
 *
 * Guarda só a tela (index.html e os arquivos do build). Nada de /api passa por
 * aqui: são dados financeiros, que não devem ficar em cache no aparelho nem
 * aparecer velhos. O vite.config.ts troca as duas marcas abaixo no build.
 */
const CACHE = 'rotina-__VERSAO__'
const ARQUIVOS = ['__ARQUIVOS__']
const TELA = '/index.html'
/** Rede que não anda não pode segurar a abertura do app. */
const ESPERA_MS = 4000

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll([TELA, ...ARQUIVOS].map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((nome) => nome !== CACHE).map((nome) => caches.delete(nome))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (evento) => {
  const { request } = evento
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return

  if (request.mode === 'navigate') evento.respondWith(abrirTela(request))
  else if (url.pathname.startsWith('/assets/')) evento.respondWith(doCache(request))
})

/** Rede primeiro, para pegar a versão nova; a tela guardada cobre queda, lentidão e servidor fora do ar. */
async function abrirTela(request) {
  const cache = await caches.open(CACHE)
  const guardada = await cache.match(TELA)
  const daRede = fetch(request).then((resposta) => {
    if (resposta.ok && resposta.headers.get('Content-Type')?.includes('text/html')) cache.put(TELA, resposta.clone())
    return resposta.status >= 500 && guardada ? guardada : resposta
  })
  if (!guardada) return daRede
  const espera = new Promise((pronto) => setTimeout(() => pronto(guardada), ESPERA_MS))
  return Promise.race([daRede.catch(() => guardada), espera])
}

/** Os arquivos do build têm hash no nome: se está no cache, é o certo. */
async function doCache(request) {
  return (await caches.match(request)) ?? fetch(request)
}
