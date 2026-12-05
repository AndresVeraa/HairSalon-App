import { useEffect, useState } from 'react'
import { Download, Share } from 'lucide-react'
import {
  canPromptInstall,
  isIphone,
  isStandalone,
  onInstallAvailability,
  promptInstall,
} from '../../utils/installPrompt'

const KEY = 'hairstyle_install_hint_closed'

// Pasos para agregar la app al inicio: botón "Instalar" en Android cuando Chrome
// lo permite; en iPhone, los pasos de Safari.
export function InstallSteps({ onInstalled }) {
  const [available, setAvailable] = useState(canPromptInstall)
  useEffect(() => onInstallAvailability(setAvailable), [])
  if (available) {
    return (
      <button
        type="button"
        onClick={async () => {
          const outcome = await promptInstall()
          if (outcome === 'accepted') onInstalled?.()
        }}
        className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#e4c88a] text-[17px] font-extrabold text-[#121212]"
      >
        <Download size={20} aria-hidden="true" /> Instalar Hair Style
      </button>
    )
  }
  return (
    <ol className="welcome-steps space-y-2 text-left text-sm text-[#cfc6b8]">
      {isIphone() ? (
        <>
          <li>
            <b>1</b>
            <span>
              Abajo en Safari toca <Share size={15} className="inline align-text-bottom text-[#e4c88a]" /> Compartir.
            </span>
          </li>
          <li>
            <b>2</b>
            <span>Elige “Agregar a inicio” y luego “Agregar”.</span>
          </li>
        </>
      ) : (
        <>
          <li>
            <b>1</b>
            <span>En Chrome toca el menú ⋮ arriba a la derecha.</span>
          </li>
          <li>
            <b>2</b>
            <span>Elige “Agregar a la pantalla principal” o “Instalar app”.</span>
          </li>
        </>
      )}
    </ol>
  )
}

// Recordatorio en la tarjeta para quien todavía no instaló la app.
export default function InstallHint() {
  const [closed, setClosed] = useState(() => {
    try {
      return isStandalone() || window.localStorage.getItem(KEY) === '1'
    } catch {
      return isStandalone()
    }
  })
  if (closed) return null
  const close = () => {
    try {
      window.localStorage.setItem(KEY, '1')
    } catch {
      /* sin almacenamiento */
    }
    setClosed(true)
  }
  return (
    <aside className="space-y-3 rounded-3xl bg-[#121212] p-5 text-left text-[#f7f2ea]">
      <div>
        <p className="font-black text-[#e4c88a]">Agrega Hair Style a tu inicio</p>
        <p className="mt-1 text-sm text-[#b9ae9c]">Así no vuelves a iniciar sesión y abres tu tarjeta con un toque.</p>
      </div>
      <InstallSteps onInstalled={close} />
      <button type="button" onClick={close} className="min-h-11 text-sm font-bold text-[#b9ae9c] underline">
        Ya la agregué / no mostrar más
      </button>
    </aside>
  )
}
