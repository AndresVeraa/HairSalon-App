import { createElement } from 'react'
import { BarChart3, CalendarDays, Home, Settings, Users } from 'lucide-react'

// Las 5 secciones del salón. "Registrar a mano" vive dentro de Hoy.
const ADMIN_SECTIONS = [
  ['list', Home, 'Hoy'],
  ['appointments', CalendarDays, 'Agenda'],
  ['loyalty', Users, 'Clientes'],
  ['stats', BarChart3, 'Plata'],
  ['settings', Settings, 'Ajustes'],
]

const isActive = (view, key) => view === key || (key === 'list' && view === 'add')

// variant "bar": barra inferior fija (celular). variant "side": menú lateral (computador).
export default function Navbar({ view, onChange, variant = 'bar', canManage = true }) {
  const sections = canManage ? ADMIN_SECTIONS : ADMIN_SECTIONS.filter(([key]) => key !== 'settings')
  if (variant === 'side') {
    return (
      <nav data-guide="nav" aria-label="Secciones" className="flex flex-col gap-1.5">
        {sections.map(([key, Icon, label]) => (
          <button
            type="button"
            key={key}
            aria-current={isActive(view, key) ? 'page' : undefined}
            onClick={() => onChange(key)}
            className={`flex h-12 items-center gap-3 rounded-2xl px-3 text-left font-bold transition ${
              isActive(view, key) ? 'bg-[#e4c88a] font-extrabold text-[#121212]' : 'text-[#f7f2ea] hover:bg-white/5'
            }`}
          >
            {createElement(Icon, { size: 20, 'aria-hidden': true })}
            {label}
          </button>
        ))}
      </nav>
    )
  }
  return (
    <nav
      data-guide="nav"
      aria-label="Secciones"
      style={{ gridTemplateColumns: `repeat(${sections.length}, minmax(0, 1fr))` }}
      className="fixed inset-x-0 bottom-0 z-40 grid gap-1 border-t border-[#e2d8c8] bg-white px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 lg:hidden"
    >
      {sections.map(([key, Icon, label]) => (
        <button
          type="button"
          key={key}
          aria-current={isActive(view, key) ? 'page' : undefined}
          onClick={() => onChange(key)}
          className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[11px] ${
            isActive(view, key) ? 'font-extrabold text-[#121212]' : 'font-bold text-[#5a534a]'
          }`}
        >
          {createElement(Icon, { size: 22, strokeWidth: isActive(view, key) ? 2.4 : 2, 'aria-hidden': true })}
          {label}
        </button>
      ))}
    </nav>
  )
}
