import { useEffect, useState } from 'react'

// Chrome en Android con "Sitio de escritorio" activado dibuja la página a ~980 px
// y todo se ve en miniatura. Se detecta porque la pantalla es de celular pero la
// ventana es ancha, y se explica cómo desactivarlo.
const inDesktopMode = () =>
  typeof window !== 'undefined' &&
  (navigator.maxTouchPoints || 0) > 0 &&
  Math.min(window.screen?.width || 0, window.screen?.height || 0) <= 600 &&
  window.innerWidth >= 800

export default function DesktopModeHint() {
  const [show, setShow] = useState(inDesktopMode)
  useEffect(() => {
    const check = () => setShow(inDesktopMode())
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])
  if (!show) return null
  return (
    <div
      role="alert"
      style={{ fontSize: 'max(28px, 2.6vw)' }}
      className="fixed inset-x-0 top-0 z-[80] bg-[#e4c88a] px-6 py-5 text-center font-extrabold leading-snug text-[#121212] shadow-lg"
    >
      Tu Chrome está en “Sitio de escritorio” y todo se ve pequeño.
      <br />
      Toca el menú ⋮ arriba a la derecha y desmarca “Sitio de escritorio”.
      <button type="button" onClick={() => setShow(false)} className="ml-3 underline">
        Cerrar
      </button>
    </div>
  )
}
