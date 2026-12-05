import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import WireframePrototype from './components/prototype/WireframePrototype.jsx'
import DesktopModeHint from './components/layout/DesktopModeHint.jsx'
import { captureInstallPrompt } from './utils/installPrompt'
import './index.css'

// Si se publicó una versión nueva mientras la app estaba abierta, los módulos
// viejos ya no existen: recargamos una sola vez para traer la versión nueva.
window.addEventListener('vite:preloadError', (event) => {
  const key = 'hairstyle_reloaded_for_update'
  try {
    if (window.sessionStorage.getItem(key)) return
    window.sessionStorage.setItem(key, '1')
  } catch {
    /* sin almacenamiento: recarga igual */
  }
  event.preventDefault()
  window.location.reload()
})
window.addEventListener('load', () => {
  window.setTimeout(() => {
    try {
      window.sessionStorage.removeItem('hairstyle_reloaded_for_update')
    } catch {
      /* sin almacenamiento */
    }
  }, 10000)
})

captureInstallPrompt()

const isWireframeRoute = window.location.pathname === '/wireframe'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {isWireframeRoute ? <WireframePrototype /> : <App />}
    <DesktopModeHint />
  </React.StrictMode>,
)
