import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'
import api from '../api/axios.js'
import { clearAiCredentials } from '../constants/aiCredentials.js'
import AuthContext from './auth-context.js'

function readStoredUser() {
  const storedUser = localStorage.getItem('devnexus_user')

  if (!storedUser) {
    return null
  }

  try {
    return JSON.parse(storedUser)
  } catch {
    localStorage.removeItem('devnexus_user')
    return null
  }
}

function readHashSession() {
  const params = new URLSearchParams(window.location.hash.slice(1))
  const accessToken = params.get('access_token')
  const refreshToken = params.get('refresh_token')

  return accessToken && refreshToken
    ? { access_token: accessToken, refresh_token: refreshToken }
    : null
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('devnexus_token'))
  const [user, setUser] = useState(readStoredUser)
  const [initializing, setInitializing] = useState(
    Boolean(token || readHashSession()),
  )

  const persistSession = useCallback((authData) => {
    if (!authData.access_token || !authData.refresh_token || !authData.user) {
      throw new Error('The email confirmation link did not include a complete session.')
    }

    localStorage.setItem('devnexus_token', authData.access_token)
    localStorage.setItem('devnexus_refresh_token', authData.refresh_token)
    localStorage.setItem('devnexus_user', JSON.stringify(authData.user))
    setToken(authData.access_token)
    setUser(authData.user)
  }, [])

  const clearSession = useCallback(() => {
    localStorage.removeItem('devnexus_token')
    localStorage.removeItem('devnexus_refresh_token')
    localStorage.removeItem('devnexus_user')
    clearAiCredentials()
    setToken(null)
    setUser(null)
  }, [])

  const refreshUser = useCallback(async () => {
    const response = await api.get('/auth/me')
    localStorage.setItem('devnexus_user', JSON.stringify(response.data))
    setUser(response.data)
    return response.data
  }, [])

  const updateStoredUser = useCallback((nextUser) => {
    localStorage.setItem('devnexus_user', JSON.stringify(nextUser))
    setUser(nextUser)
  }, [])

  useEffect(() => {
    let cancelled = false

    const initialize = async () => {
      const hashSession = readHashSession()

      try {
        if (hashSession) {
          const response = await api.post('/auth/session', hashSession)
          if (!cancelled) {
            persistSession(response.data)
            window.history.replaceState(
              {},
              document.title,
              `${window.location.pathname}${window.location.search}`,
            )
          }
        } else if (token) {
          try {
            await refreshUser()
          } catch {
            const refreshToken = localStorage.getItem('devnexus_refresh_token')
            if (!refreshToken) {
              throw new Error('No refresh token was available.')
            }

            const response = await api.post('/auth/session', {
              access_token: token,
              refresh_token: refreshToken,
            })
            if (!cancelled) {
              persistSession(response.data)
            }
          }
        }
      } catch {
        if (!cancelled) {
          clearSession()
        }
      } finally {
        if (!cancelled) {
          setInitializing(false)
        }
      }
    }

    void initialize()

    return () => {
      cancelled = true
    }
  }, [clearSession, persistSession, refreshUser, token])

  const login = useCallback(
    async (payload) => {
      const response = await api.post('/auth/login', payload)
      persistSession(response.data)
      return response.data
    },
    [persistSession],
  )

  const register = useCallback(
    async (payload) => {
      const response = await api.post('/auth/register', payload)
      if (response.data.access_token) {
        persistSession(response.data)
      }
      return response.data
    },
    [persistSession],
  )

  const value = useMemo(
    () => ({
      initializing,
      isAuthenticated: Boolean(token && user),
      login,
      logout: clearSession,
      refreshUser,
      register,
      token,
      updateStoredUser,
      user,
    }),
    [
      clearSession,
      initializing,
      login,
      refreshUser,
      register,
      token,
      updateStoredUser,
      user,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
