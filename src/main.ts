import './style.css'
import { init } from './render'

init().catch(() => {
  const notice = document.getElementById('system-notice')
  if (notice) {
    notice.textContent = 'No fue posible inicializar el sistema.'
    notice.className = 'flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold bg-red-50 text-red-800 border border-red-200'
    notice.hidden = false
  }
})
