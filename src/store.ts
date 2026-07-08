import { config } from './config'
import type { Appointment, User } from './types'
import { getState, setState } from './state'

const STORAGE_KEY = config.storagePrefix + '_registros'
const AUTH_TOKEN_KEY = config.storagePrefix + '_auth_token'
const AUTH_USER_KEY = config.storagePrefix + '_auth_user'
const THEME_KEY = config.storagePrefix + '_theme'

export function loadLocalAppointments(): Appointment[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveLocalAppointments(): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(getState().appointments))
}

export function saveAuthSession(token: string, user: User | null): void {
  setState({ authToken: token, currentUser: user })

  if (token && user) {
    localStorage.setItem(AUTH_TOKEN_KEY, token)
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user))
  } else {
    localStorage.removeItem(AUTH_TOKEN_KEY)
    localStorage.removeItem(AUTH_USER_KEY)
  }
}

export function restoreAuthSession(): void {
  const token = localStorage.getItem(AUTH_TOKEN_KEY)
  const userRaw = localStorage.getItem(AUTH_USER_KEY)

  if (!token || !userRaw) {
    saveAuthSession('', null)
    return
  }

  try {
    const user = JSON.parse(userRaw) as User
    saveAuthSession(token, user)
  } catch {
    saveAuthSession('', null)
  }
}

export function getTheme(): string | null {
  return localStorage.getItem(THEME_KEY)
}

export function saveTheme(theme: string): void {
  localStorage.setItem(THEME_KEY, theme)
}
