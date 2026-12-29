import axios from 'axios'

// A sessão fica em um cookie HttpOnly, que o navegador manda sozinho e nenhum
// script lê. X-Rotina prova ao servidor que o pedido saiu do app: página de
// outra origem não consegue mandar cabeçalho próprio.
const client = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Rotina': '1',
  },
  timeout: 10000,
})

// Na abertura e na saída, quem trata o 401 é o AuthContext.
const DO_CONTEXTO = ['/auth/me', '/auth/cookie', '/auth/logout']

client.interceptors.response.use(
  (response) => response,
  (error) => {
    const sessaoCaiu = error.response?.status === 401 && !DO_CONTEXTO.includes(error.config?.url ?? '')
    if (sessaoCaiu && window.location.pathname !== '/login') window.location.href = '/login'
    if (error.response) {
      if (error.response.status !== 401) console.error('API Error:', error.response.status, error.response.data)
    } else if (error.request) {
      console.error('Network Error:', error.message)
    }
    return Promise.reject(error)
  },
)

export default client
