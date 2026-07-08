export type Status = 'pendiente' | 'confirmada' | 'completada' | 'cancelada'

export interface Appointment {
  id: string
  clientName: string
  clientPhone: string
  service: string
  date: string
  time: string
  status: Status
  notes: string
  createdAt: string
}

export interface User {
  email: string
  name: string
  role: 'admin' | 'asesor'
}

export interface Config {
  apiBaseUrl: string
  storagePrefix: string
  devMode: boolean
}

export type DataSource = 'local' | 'api'

export interface AuthResponse {
  token: string
  user: User
}
