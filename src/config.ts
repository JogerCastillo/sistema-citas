import type { Config } from './types'

export const config: Config = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api',
  storagePrefix: import.meta.env.VITE_STORAGE_PREFIX || 'sistema_citas',
  devMode: import.meta.env.VITE_DEV_MODE === 'true',
}
