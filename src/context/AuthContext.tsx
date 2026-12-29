import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import axios from 'axios'
import client from '../api/client'
import type { User } from '../types'

interface AuthContextValue {
  user: User | null
  isLoading: boolean
  isAuthenticated: boolean
  /** O servidor não respondeu na abertura: não dá para saber se há sessão. */
  semConexao: boolean
  tentarDeNovo: () => void
  login: (user: User) => void
  /** Rejeita se o servidor não respondeu: sem ele o cookie não é apagado e a sessão continua. */
  logout: () => Promise<void>
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

/** Onde o token ficava antes do cookie; o app já se chamou BillSync. */
const TOKENS_ANTIGOS = ['rotina_token', 'billsync_token']

const statusDe = (err: unknown): number | undefined => (axios.isAxiosError(err) ? err.response?.status : undefined)

/** Quem entrou antes do cookie não precisa pedir código de novo: o token vira cookie e sai do navegador. */
async function trocarTokenAntigo(): Promise<void> {
  const token = TOKENS_ANTIGOS.map((chave) => localStorage.getItem(chave)).find(Boolean)
  if (!token) return
  try {
    await client.post('/auth/cookie', undefined, { headers: { Authorization: `Bearer ${token}` } })
  } catch (err) {
    // 401 é token vencido: nada a trocar. Sem rede, fica para a próxima abertura.
    if (statusDe(err) !== 401) throw err
  }
  TOKENS_ANTIGOS.forEach((chave) => localStorage.removeItem(chave))
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [semConexao, setSemConexao] = useState(false)

  const abrir = useCallback(async () => {
    setIsLoading(true)
    try {
      await trocarTokenAntigo()
      const { data } = await client.get<User>('/auth/me')
      setUser(data)
      setSemConexao(false)
    } catch (err) {
      setUser(null)
      setSemConexao(statusDe(err) !== 401)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => { void abrir() }, [abrir])

  const login = useCallback((novo: User) => setUser(novo), [])

  const logout = useCallback(async () => {
    try {
      await client.post('/auth/logout')
    } catch (err) {
      if (statusDe(err) !== 401) throw err
    }
    // Recarrega a página: nada desta conta pode ficar na memória para quem entrar depois.
    window.location.href = '/login'
  }, [])

  const refreshUser = useCallback(async () => {
    const res = await client.get<User>('/auth/me')
    setUser(res.data)
  }, [])

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        semConexao,
        tentarDeNovo: abrir,
        login,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = (): AuthContextValue => {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
