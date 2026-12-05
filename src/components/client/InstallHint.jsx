import { useState } from 'react'

const KEY = 'hairstyle_install_hint_closed'
const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true)

// Aviso de una sola vez: agregar la app a la pantalla de inicio mantiene la
// sesión guardada (Safari en iPhone puede borrarla tras días sin abrir la web).
export default function InstallHint() {
  const [closed, setClosed] = useState(() => {
    try {
      return isStandalone() || window.localStorage.getItem(KEY) === '1'
    } catch {
      return isStandalone()
    }
  })
  if (closed) return null
  const iphone = /iphone|ipad|ipod/i.test(navigator.userAgent)
  const close = () => {
    try {
      window.localStorage.setItem(KEY, '1')
    } catch {
      /* sin almacenamiento */
    }
    setClosed(true)
  }
  return (
    <aside className="rounded-3xl bg-[#121212] p-5 text-left text-[#f7f2ea]">
      <p className="font-black text-[#e4c88a]">Agrega Hair Style a tu inicio</p>
      <p className="mt-1 text-sm text-[#b9ae9c]">
        Así no vuelves a iniciar sesión y abres tu tarjeta con un toque.{' '}
        {iphone
          ? 'En Safari toca Compartir y luego "Agregar a inicio".'
          : 'En Chrome toca el menú ⋮ y luego "Agregar a la pantalla principal".'}
      </p>
      <button
        type="button"
        onClick={close}
        className="mt-3 min-h-11 rounded-xl bg-[#e4c88a] px-4 text-sm font-black text-[#121212]"
      >
        Entendido
      </button>
    </aside>
  )
}
