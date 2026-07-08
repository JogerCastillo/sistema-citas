import type { Appointment, Status, User } from './types'
import { getState, setState, VALID_STATUSES } from './state'
import { config } from './config'
import { requestApi, detectApiAvailability } from './api'
import { loadLocalAppointments, saveLocalAppointments, saveAuthSession, restoreAuthSession } from './store'

let chartInstance: import('chart.js').Chart | null = null

/* ---------- DOM Cache ---------- */

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T

const dom = {
  statusLabel: $<HTMLElement>('data-source-status'),
  notice: $<HTMLElement>('system-notice'),
  authPanel: $<HTMLElement>('auth-panel'),
  lockedPanel: $<HTMLElement>('locked-panel'),
  sessionChip: $<HTMLElement>('session-chip'),
  sessionUser: $<HTMLElement>('session-user'),
  logoutBtn: $<HTMLButtonElement>('logout-btn'),
  authForm: $<HTMLFormElement>('auth-form'),
  authEmail: $<HTMLInputElement>('auth-email'),
  authPass: $<HTMLInputElement>('auth-password'),

  kpiGrid: $<HTMLElement>('kpi-grid'),
  kpiToday: $<HTMLElement>('kpi-today'),
  kpiPending: $<HTMLElement>('kpi-pending'),
  kpiCompleted: $<HTMLElement>('kpi-completed'),
  kpiClients: $<HTMLElement>('kpi-clients'),

  formPanel: $<HTMLElement>('form-panel'),
  form: $<HTMLFormElement>('appointment-form'),
  formMode: $<HTMLElement>('form-mode'),
  appointmentId: $<HTMLInputElement>('appointment-id'),
  clientName: $<HTMLInputElement>('client-name'),
  clientPhone: $<HTMLInputElement>('client-phone'),
  service: $<HTMLInputElement>('service'),
  date: $<HTMLInputElement>('date'),
  time: $<HTMLInputElement>('time'),
  status: $<HTMLSelectElement>('status'),
  notes: $<HTMLTextAreaElement>('notes'),
  submitBtn: $<HTMLButtonElement>('submit-btn'),
  cancelEditBtn: $<HTMLButtonElement>('cancel-edit-btn'),

  search: $<HTMLInputElement>('search'),
  filterStatus: $<HTMLSelectElement>('filter-status'),
  filterDate: $<HTMLInputElement>('filter-date'),

  tablePanel: $<HTMLElement>('table-panel'),
  tableBody: $<HTMLElement>('appointment-body'),
  emptyState: $<HTMLElement>('empty-state'),
  rowTemplate: $<HTMLTemplateElement>('row-template'),
  chartContainer: $<HTMLElement>('chart-container'),
}

/* ---------- Helpers ---------- */

function sanitize(value: string): string {
  return value.replace(/[<>&"']/g, (ch) => {
    const map: Record<string, string> = { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#x27;' }
    return map[ch] || ch
  }).trim()
}

function validateStatus(s: string): Status {
  return VALID_STATUSES.includes(s) ? (s as Status) : 'pendiente'
}

function sortAppointments(list: Appointment[]): Appointment[] {
  return list.sort((a, b) => {
    return new Date(a.date + 'T' + a.time).getTime() - new Date(b.date + 'T' + b.time).getTime()
  })
}

function formatDate(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00')
  if (isNaN(d.getTime())) return dateStr
  return d.toLocaleDateString('es-CO', {
    weekday: 'short', day: '2-digit', month: 'short', year: 'numeric',
  })
}

function nextStatus(current: Status): Status {
  const flow: Status[] = ['pendiente', 'confirmada', 'completada', 'cancelada']
  const idx = flow.indexOf(current)
  return flow[(idx + 1) % flow.length]
}

/* ---------- Notifications ---------- */

let noticeTimer: ReturnType<typeof setTimeout> | null = null

function showNotice(message: string, tone: 'info' | 'success' | 'warning' | 'error' = 'info'): void {
  if (noticeTimer) { clearTimeout(noticeTimer); noticeTimer = null }
  if (!message) { dom.notice.hidden = true; dom.notice.textContent = ''; return }

  dom.notice.textContent = message
  dom.notice.className = `flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold shadow-sm animate-fade-in ${tone === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800' : tone === 'error' ? 'bg-red-50 text-red-800 border border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800' : tone === 'warning' ? 'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800' : 'bg-sky-50 text-sky-800 border border-sky-200 dark:bg-sky-900/30 dark:text-sky-300 dark:border-sky-800'}`
  dom.notice.hidden = false

  noticeTimer = setTimeout(() => {
    dom.notice.hidden = true
    dom.notice.textContent = ''
    dom.notice.className = ''
    noticeTimer = null
  }, 4200)
}

/* ---------- UI State ---------- */

function setMainVisibility(visible: boolean): void {
  dom.kpiGrid.hidden = !visible
  dom.formPanel.hidden = !visible
  dom.tablePanel.hidden = !visible
  dom.chartContainer.hidden = !visible
}

function updateSessionUI(): void {
  const state = getState()
  const isApi = state.dataSource === 'api'
  const hasSession = !!state.authToken && !!state.currentUser

  dom.authPanel.hidden = !isApi || hasSession
  dom.lockedPanel.hidden = !isApi || hasSession
  dom.sessionChip.hidden = !isApi || !hasSession

  if (hasSession && state.currentUser) {
    dom.sessionUser.textContent = `${state.currentUser.name} (${state.currentUser.role})`
  } else {
    dom.sessionUser.textContent = ''
  }

  setMainVisibility(!isApi || hasSession)
}

function updateStatusLabel(): void {
  const state = getState()
  dom.statusLabel.textContent = state.dataSource === 'api'
    ? 'Modo de datos: API conectada'
    : 'Modo de datos: local (sin API)'
}

/* ---------- Auth ---------- */

async function handleAuthSubmit(e: Event): Promise<void> {
  e.preventDefault()
  const email = dom.authEmail.value.trim()
  const password = dom.authPass.value

  if (!email || !password) { alert('Ingresa correo y contraseña.'); return }

  try {
    const response = await requestApi<{ token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })
    saveAuthSession(response.token, response.user)
    dom.authForm.reset()
    updateSessionUI()
    showNotice('Sesión iniciada correctamente.', 'success')
    await refreshAppointments()
  } catch (err) {
    showNotice((err as Error).message || 'No se pudo iniciar sesión.', 'error')
  }
}

function handleLogout(): void {
  saveAuthSession('', null)
  setState({ appointments: [] })
  dom.tableBody.innerHTML = ''
  renderKpis()
  updateSessionUI()
  showNotice('Sesión cerrada.', 'info')
}

/* ---------- Form ---------- */

function getFormData(): Partial<Appointment> {
  return {
    id: dom.appointmentId.value,
    clientName: dom.clientName.value,
    clientPhone: dom.clientPhone.value,
    service: dom.service.value,
    date: dom.date.value,
    time: dom.time.value,
    status: dom.status.value,
    notes: dom.notes.value,
  }
}

function validateForm(data: Partial<Appointment>): string | null {
  if (!data.clientName || !data.clientPhone || !data.service || !data.date || !data.time || !data.status) {
    return 'Completa todos los campos obligatorios.'
  }
  const d = new Date(data.date + 'T' + data.time)
  if (isNaN(d.getTime())) return 'La fecha y la hora no son válidas.'
  return null
}

function resetForm(): void {
  dom.form.reset()
  dom.appointmentId.value = ''
  dom.status.value = 'pendiente'
  dom.formMode.textContent = 'Modo actual: nueva cita'
  dom.submitBtn.textContent = 'Guardar cita'
}

function setEditMode(a: Appointment): void {
  dom.appointmentId.value = a.id
  dom.clientName.value = a.clientName
  dom.clientPhone.value = a.clientPhone
  dom.service.value = a.service
  dom.date.value = a.date
  dom.time.value = a.time
  dom.status.value = a.status
  dom.notes.value = a.notes || ''
  dom.formMode.textContent = 'Modo actual: edición'
  dom.submitBtn.textContent = 'Actualizar cita'
  dom.clientName.focus()
  dom.formPanel.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function createAppointment(data: Partial<Appointment>): Appointment {
  return {
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    clientName: sanitize(data.clientName || ''),
    clientPhone: sanitize(data.clientPhone || ''),
    service: sanitize(data.service || ''),
    date: data.date || '',
    time: data.time || '',
    status: validateStatus(data.status || 'pendiente'),
    notes: sanitize(data.notes || ''),
    createdAt: new Date().toISOString(),
  }
}

async function handleFormSubmit(e: Event): Promise<void> {
  e.preventDefault()
  const state = getState()

  if (state.dataSource === 'api' && !state.authToken) {
    alert('Inicia sesión para guardar cambios.')
    return
  }

  const data = getFormData()
  const error = validateForm(data)
  if (error) { alert(error); return }

  try {
    if (state.dataSource === 'api') {
      const payload = {
        clientName: (data.clientName || '').trim(),
        clientPhone: (data.clientPhone || '').trim(),
        service: (data.service || '').trim(),
        date: data.date || '',
        time: data.time || '',
        status: data.status || 'pendiente',
        notes: (data.notes || '').trim(),
      }

      if (data.id) {
        await requestApi('/appointments/' + data.id, {
          method: 'PUT', body: JSON.stringify(payload),
        })
      } else {
        await requestApi('/appointments', {
          method: 'POST', body: JSON.stringify(payload),
        })
      }
    } else {
      const items = [...state.appointments]
      if (data.id) {
        const idx = items.findIndex((a) => a.id === data.id)
        if (idx !== -1) {
          items[idx] = {
            id: items[idx].id,
            createdAt: items[idx].createdAt,
            clientName: sanitize(data.clientName || ''),
            clientPhone: sanitize(data.clientPhone || ''),
            service: sanitize(data.service || ''),
            date: data.date || '',
            time: data.time || '',
            status: validateStatus(data.status || 'pendiente'),
            notes: sanitize(data.notes || ''),
          }
        }
      } else {
        items.push(createAppointment(data))
      }
      setState({ appointments: sortAppointments(items) })
      saveLocalAppointments()
    }

    resetForm()
    showNotice(data.id ? 'Cita actualizada.' : 'Cita guardada.', 'success')
    await refreshAppointments()
  } catch (err) {
    showNotice((err as Error).message || 'No se pudo guardar la cita.', 'error')
  }
}

/* ---------- Filter ---------- */

function applyFilters(list: Appointment[]): Appointment[] {
  const query = dom.search.value.trim().toLowerCase()
  const status = dom.filterStatus.value
  const date = dom.filterDate.value

  return list.filter((a) => {
    const text = !query ||
      a.clientName.toLowerCase().includes(query) ||
      a.clientPhone.toLowerCase().includes(query) ||
      a.service.toLowerCase().includes(query)

    const st = status === 'todos' || a.status === status
    const dt = !date || a.date === date

    return text && st && dt
  })
}

/* ---------- Table ---------- */

async function handleRowAction(e: Event): Promise<void> {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]')
  if (!btn) return

  const row = btn.closest('tr')
  if (!row) return

  const id = row.dataset.id
  if (!id) return

  const state = getState()
  const idx = state.appointments.findIndex((a) => a.id === id)
  if (idx === -1) return

  try {
    if (btn.dataset.action === 'edit') {
      setEditMode(state.appointments[idx])
      return
    }

    if (btn.dataset.action === 'delete') {
      if (!window.confirm('Esta acción eliminará la cita seleccionada.')) return
      if (state.dataSource === 'api') {
        await requestApi('/appointments/' + id, { method: 'DELETE' })
      } else {
        const items = [...state.appointments]
        items.splice(idx, 1)
        setState({ appointments: items })
        saveLocalAppointments()
      }
      showNotice('Cita eliminada.', 'success')
      await refreshAppointments()
      return
    }

    if (btn.dataset.action === 'toggle') {
      const status = nextStatus(state.appointments[idx].status)
      if (state.dataSource === 'api') {
        await requestApi('/appointments/' + id + '/status', {
          method: 'PATCH', body: JSON.stringify({ status }),
        })
      } else {
        const items = [...state.appointments]
        items[idx] = { ...items[idx], status }
        setState({ appointments: items })
        saveLocalAppointments()
      }
      showNotice('Estado actualizado a ' + status + '.', 'info')
      await refreshAppointments()
    }
  } catch (err) {
    showNotice((err as Error).message || 'No se pudo completar la acción.', 'error')
  }
}

function renderTable(): void {
  const state = getState()
  const visible = applyFilters(state.appointments)
  dom.tableBody.innerHTML = ''

  if (visible.length === 0) {
    dom.emptyState.classList.add('!flex')
    return
  }

  dom.emptyState.classList.remove('!flex')

  for (const a of visible) {
    const node = dom.rowTemplate.content.cloneNode(true) as DocumentFragment
    const row = node.querySelector('tr')!
    row.dataset.id = a.id

    node.querySelector<HTMLElement>('[data-client-name]')!.textContent = a.clientName
    node.querySelector<HTMLElement>('[data-client-phone]')!.textContent = a.clientPhone
    node.querySelector<HTMLElement>('[data-service]')!.textContent = a.service
    node.querySelector<HTMLElement>('[data-date]')!.textContent = formatDate(a.date)
    node.querySelector<HTMLElement>('[data-time]')!.textContent = a.time

    const pill = node.querySelector<HTMLElement>('[data-status]')!
    pill.textContent = a.status
    pill.className = `status-pill status-pill--${a.status}`

    if (state.dataSource === 'api' && state.currentUser && state.currentUser.role !== 'admin') {
      const del = node.querySelector<HTMLButtonElement>('[data-action="delete"]')
      del.disabled = true
      del.title = 'Solo admin puede eliminar registros'
      del.classList.remove('btn--table-danger')
    }

    dom.tableBody.appendChild(node)
  }
}

/* ---------- KPI ---------- */

function renderKpis(): void {
  const state = getState()
  const today = new Date().toISOString().slice(0, 10)

  const totalToday = state.appointments.filter((a) => a.date === today).length
  const totalPending = state.appointments.filter((a) => a.status === 'pendiente' || a.status === 'confirmada').length
  const totalCompleted = state.appointments.filter((a) => a.status === 'completada').length
  const uniqueClients = new Set(
    state.appointments.map((a) => (a.clientName + '|' + a.clientPhone).toLowerCase())
  ).size

  dom.kpiToday.textContent = String(totalToday || 0)
  dom.kpiPending.textContent = String(totalPending || 0)
  dom.kpiCompleted.textContent = String(totalCompleted || 0)
  dom.kpiClients.textContent = String(uniqueClients || 0)
}

/* ---------- Chart ---------- */

async function renderChart(): Promise<void> {
  const state = getState()
  const { Chart, registerables } = await import('chart.js')
  Chart.register(...registerables)

  const statusCount: Record<string, number> = {
    pendiente: 0, confirmada: 0, completada: 0, cancelada: 0,
  }

  for (const a of state.appointments) {
    if (statusCount[a.status] !== undefined) statusCount[a.status]++
  }

  const canvas = document.getElementById('status-chart') as HTMLCanvasElement | null
  if (!canvas) return

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  if (chartInstance) chartInstance.destroy()

  const isDark = document.documentElement.classList.contains('dark')

  chartInstance = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: ['Pendientes', 'Confirmadas', 'Completadas', 'Canceladas'],
      datasets: [{
        data: [statusCount.pendiente, statusCount.confirmada, statusCount.completada, statusCount.cancelada],
        backgroundColor: [
          isDark ? '#f59e0b' : '#d97706',
          isDark ? '#38bdf8' : '#0284c7',
          isDark ? '#34d399' : '#059669',
          isDark ? '#f87171' : '#dc2626',
        ],
        borderWidth: 0,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            font: { family: 'Inter', size: 12 },
            color: isDark ? '#e2e8f0' : '#44403c',
            padding: 16,
            usePointStyle: true,
            pointStyle: 'circle',
          },
        },
      },
      cutout: '70%',
    },
  })
}

/* ---------- Seed Data ---------- */

function seedLocalData(): void {
  const state = getState()
  if (state.appointments.length > 0 || !config.devMode) return

  const now = new Date()
  const tomorrow = new Date(now.getTime() + 86400000)

  const seed: Appointment[] = [
    {
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + '-1',
      clientName: 'Camila Torres',
      clientPhone: '+57 300 222 1100',
      service: 'Valoración inicial',
      date: now.toISOString().slice(0, 10),
      time: '09:30',
      status: 'pendiente',
      notes: 'Cliente nuevo',
      createdAt: now.toISOString(),
    },
    {
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + '-2',
      clientName: 'Andrés Velásquez',
      clientPhone: '+57 301 545 8832',
      service: 'Control de seguimiento',
      date: tomorrow.toISOString().slice(0, 10),
      time: '15:00',
      status: 'confirmada',
      notes: '',
      createdAt: now.toISOString(),
    },
  ]

  setState({ appointments: sortAppointments(seed) })
  saveLocalAppointments()
}

/* ---------- Refresh ---------- */

async function refreshAppointments(): Promise<void> {
  const state = getState()

  if (state.dataSource === 'api') {
    if (!state.authToken) {
      setState({ appointments: [] })
      renderAll()
      return
    }
    const data = await requestApi<Appointment[]>('/appointments')
    setState({ appointments: data || [] })
  } else {
    setState({ appointments: loadLocalAppointments() })
    seedLocalData()
  }

  renderAll()
}

function renderAll(): void {
  const state = getState()
  setState({ appointments: sortAppointments([...state.appointments]) })
  renderKpis()
  renderTable()
  renderChart()
}

/* ---------- Init ---------- */

export async function init(): Promise<void> {
  const apiAvailable = await detectApiAvailability()
  if (apiAvailable) {
    setState({ dataSource: 'api' })
    restoreAuthSession()
    const hasSession = !!getState().authToken
    if (hasSession) {
      try {
        const me = await requestApi<{ user: User }>('/auth/me')
        saveAuthSession(getState().authToken, me.user)
      } catch {
        saveAuthSession('', null)
      }
    }
    showNotice('API conectada y lista para trabajar con autenticación.', 'success')
  } else {
    setState({ dataSource: 'local' })
    showNotice('No se detectó la API. Modo local activado con almacenamiento persistente.', 'info')
  }

  updateStatusLabel()
  updateSessionUI()
  bindEvents()
  await refreshAppointments()

  restoreTheme()
  initRevealObserver()
}

function bindEvents(): void {
  dom.authForm.addEventListener('submit', handleAuthSubmit)
  dom.logoutBtn.addEventListener('click', handleLogout)
  dom.form.addEventListener('submit', handleFormSubmit)
  dom.cancelEditBtn.addEventListener('click', resetForm)
  dom.search.addEventListener('input', renderTable)
  dom.filterStatus.addEventListener('change', renderTable)
  dom.filterDate.addEventListener('change', renderTable)
  dom.tableBody.addEventListener('click', handleRowAction)
  document.getElementById('theme-toggle')?.addEventListener('click', toggleTheme)
}

/* ---------- Dark Mode ---------- */

function restoreTheme(): void {
  const saved = localStorage.getItem(config.storagePrefix + '_theme')
  if (saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.classList.add('dark')
  }
}

function toggleTheme(): void {
  const html = document.documentElement
  html.classList.toggle('dark')
  localStorage.setItem(config.storagePrefix + '_theme',
    html.classList.contains('dark') ? 'dark' : 'light')
  renderChart()
}

/* ---------- Reveal Animation ---------- */

function initRevealObserver(): void {
  const els = document.querySelectorAll<HTMLElement>('[data-reveal]')
  if (!els.length) return

  if ('IntersectionObserver' in window) {
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible')
            obs.unobserve(entry.target)
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -30px 0px' }
    )
    els.forEach((el) => obs.observe(el))
  } else {
    els.forEach((el) => el.classList.add('is-visible'))
  }
}
