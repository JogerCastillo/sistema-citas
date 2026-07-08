import { config } from './config'
import { getState } from './state'

export async function requestApi<T = unknown>(path: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {}
  const state = getState()

  if (state.authToken) {
    headers['Authorization'] = `Bearer ${state.authToken}`
  }

  if (options?.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json'
  }

  const response = await fetch(config.apiBaseUrl + path, {
    ...options,
    headers: { ...headers, ...(options?.headers as Record<string, string>) },
  })

  if (!response.ok) {
    let message = 'No se pudo completar la solicitud.'
    try {
      const payload = await response.json()
      message = payload.message || message
    } catch {
      /* ignore parse errors */
    }
    throw new Error(message)
  }

  if (response.status === 204) return null as T
  return response.json() as Promise<T>
}

export async function detectApiAvailability(): Promise<boolean> {
  try {
    const response = await fetch(config.apiBaseUrl + '/health')
    const health = response.ok ? await response.json() : null
    return health?.auth === true
  } catch {
    return false
  }
}
