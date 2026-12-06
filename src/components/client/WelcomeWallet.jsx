import { useState } from 'react'
import { Gift, Scissors, Sparkles } from 'lucide-react'
import GoldDust from '../effects/GoldDust'
import BrandMark from '../brand/BrandMark'
import { InstallSteps } from './InstallHint'
import { isStandalone } from '../../utils/installPrompt'

const KEY = 'hairstyle_welcome_done'
const seen = () => {
  try {
    return window.localStorage.getItem(KEY) === '1'
  } catch {
    return true
  }
}

// Se muestra una vez, justo después de confirmar el correo: la Wallet ya está
// lista y se invita a instalar la app en el inicio del celular.
export default function WelcomeWallet({ name = '', points = 0, onClose }) {
  const [open, setOpen] = useState(() => !seen())
  if (!open) return null
  const close = () => {
    try {
      window.localStorage.setItem(KEY, '1')
    } catch {
      /* sin almacenamiento */
    }
    setOpen(false)
    onClose?.()
  }
  const installed = isStandalone()
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="welcome-title" className="quick-charge">
      <div className="quick-charge__panel relative overflow-hidden text-center">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-52">
          <GoldDust shape="ring" density={0.6} />
        </div>
        <div className="relative z-10 flex flex-col items-center pt-6">
          <BrandMark size={72} />
          <p className="mt-4 text-base font-bold text-[#e4c88a]">Salón y barbería</p>
          <h2 id="welcome-title" className="mt-1 font-serif text-3xl font-bold leading-tight">
            ¡Tu tarjeta está lista{name ? `, ${name}` : ''}!
          </h2>
          <p className="mt-2 text-[17px] text-[#f1ebe1]">Ya no tienes que volver a revisar tu correo en este celular.</p>
        </div>
        <ul className="relative z-10 mt-5 space-y-2 text-left text-[17px] leading-snug">
          <li className="flex items-center gap-3 rounded-2xl bg-white/5 p-3">
            <Sparkles size={20} className="shrink-0 text-[#e4c88a]" aria-hidden="true" />
            <span>
              Empiezas con <b className="text-[#e4c88a]">{points || 10} puntos</b> de regalo.
            </span>
          </li>
          <li className="flex items-center gap-3 rounded-2xl bg-white/5 p-3">
            <Scissors size={20} className="shrink-0 text-[#e4c88a]" aria-hidden="true" />
            <span>Cada corte te da un sello. Con 4 sellos, tu siguiente corte vale la mitad.</span>
          </li>
          <li className="flex items-center gap-3 rounded-2xl bg-white/5 p-3">
            <Gift size={20} className="shrink-0 text-[#e4c88a]" aria-hidden="true" />
            <span>Cambia tus puntos por premios en «Premios».</span>
          </li>
        </ul>
        {!installed && (
          <div className="relative z-10 mt-5 space-y-3 rounded-2xl border border-[#e4c88a]/30 p-4 text-left">
            <p className="text-lg font-extrabold text-[#e4c88a]">Ponla en la pantalla de tu celular</p>
            <p className="text-base text-[#f1ebe1]">Queda como una app: la abres con un toque, sin volver a entrar.</p>
            <InstallSteps onInstalled={close} />
          </div>
        )}
        <button
          type="button"
          onClick={close}
          className="relative z-10 mt-5 min-h-14 w-full rounded-2xl border-2 border-white/30 text-lg font-extrabold"
        >
          {installed ? 'Ver mi tarjeta' : 'Ahora no, ver mi tarjeta'}
        </button>
      </div>
    </div>
  )
}
