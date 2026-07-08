import type { Appointment, User, DataSource } from './types'

interface AppState {
  appointments: Appointment[]
  dataSource: DataSource
  authToken: string
  currentUser: User | null
}

const state: AppState = {
  appointments: [],
  dataSource: 'local',
  authToken: '',
  currentUser: null,
}

export function getState(): AppState {
  return state
}

export function setState(partial: Partial<AppState>): void {
  Object.assign(state, partial)
}

export const VALID_STATUSES: readonly string[] = ['pendiente', 'confirmada', 'completada', 'cancelada']
