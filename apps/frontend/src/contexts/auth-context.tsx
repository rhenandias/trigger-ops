import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, getStoredToken, setStoredToken, type UserInfo } from '@/lib/api'

interface AuthContextValue {
  user: UserInfo | null
  loading: boolean
  needsSetup: boolean
  login: (email: string, password: string) => Promise<void>
  completeSetup: (name: string, email: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserInfo | null>(null)
  const [needsSetup, setNeedsSetup] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const init = async () => {
      try {
        const status = await api.setupStatus()
        if (status.needsSetup) {
          setNeedsSetup(true)
          setStoredToken(null)
          setUser(null)
          return
        }
        setNeedsSetup(false)
      } catch {
        // Se API estiver indisponível, continua para tentar restaurar ou exibir login
      }

      const token = getStoredToken()
      if (!token) {
        return
      }

      try {
        const me = await api.me()
        setUser(me)
      } catch {
        setStoredToken(null)
        setUser(null)
      }
    }

    init().finally(() => setLoading(false))
  }, [])

  const login = async (email: string, password: string) => {
    const result = await api.login(email, password)
    setStoredToken(result.accessToken)
    setUser(result.user)
    setNeedsSetup(false)
  }

  const completeSetup = async (name: string, email: string, password: string) => {
    const result = await api.setup(name, email, password)
    setStoredToken(result.accessToken)
    setUser(result.user)
    setNeedsSetup(false)
  }

  const logout = () => {
    setStoredToken(null)
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, needsSetup, login, completeSetup, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth deve ser usado dentro de AuthProvider')
  }
  return ctx
}
