// Instalación de la app en el inicio del celular.
// Chrome en Android avisa con "beforeinstallprompt": se guarda para mostrar un
// botón "Instalar" propio. iPhone no tiene ese aviso: se explican los pasos.
let deferred = null
const listeners = new Set()

export function captureInstallPrompt() {
  if (typeof window === 'undefined') return
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferred = event
    listeners.forEach((listener) => listener(true))
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    listeners.forEach((listener) => listener(false))
  })
}

export const canPromptInstall = () => Boolean(deferred)
export const onInstallAvailability = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export async function promptInstall() {
  if (!deferred) return 'unavailable'
  const event = deferred
  deferred = null
  listeners.forEach((listener) => listener(false))
  event.prompt()
  const choice = await event.userChoice.catch(() => null)
  return choice?.outcome || 'dismissed'
}

export const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true)

export const isIphone = () => typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent)
