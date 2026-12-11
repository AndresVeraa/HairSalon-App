import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell, MessageCircle, X } from 'lucide-react'
import { getMyNotifications, markNotificationsRead } from '../../services/loyaltyService'
import { supabase } from '../../lib/supabaseClient'

// Respaldo del tiempo real: cada 60 s (menos peticiones a Supabase).
const POLL_MS = 60000
const ago = (iso) => {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (minutes < 1) return 'ahora'
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.round(minutes / 60)
  return hours < 24 ? `hace ${hours} h` : new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })
}
const whatsapp = (phone, text) => {
  const digits = (phone || '').replace(/\D/g, '')
  if (!digits) return ''
  return `https://wa.me/${digits.length === 10 ? `57${digits}` : digits}?text=${encodeURIComponent(text)}`
}

// Campanita de avisos (salón y cliente). Se actualiza sola, vibra con avisos nuevos
// y al tocar un aviso lleva a donde se responde.
export default function NotificationBell({ onOpen, forSalon = false }) {
  const [items, setItems] = useState([])
  const [open, setOpen] = useState(false)
  const known = useRef(null)
  const rootRef = useRef(null)

  const load = useCallback(async () => {
    try {
      const rows = await getMyNotifications()
      const ids = new Set(rows.map((row) => row.id))
      const fresh = known.current && rows.some((row) => !known.current.has(row.id) && !row.read_at)
      if (fresh) {
        navigator.vibrate?.([100, 50, 100])
        // Avisa al resto de la app (agenda, mis citas) para que se recargue ya.
        window.dispatchEvent(new CustomEvent('hairstyle:aviso'))
      }
      known.current = ids
      setItems(rows)
    } catch {
      /* sin conexión: se reintenta en el siguiente ciclo */
    }
  }, [])

  useEffect(() => {
    load()
    // La campana que está oculta (la del celular en computador o al revés) no consulta.
    const visible = () => document.visibilityState === 'visible' && rootRef.current?.offsetParent !== null
    const timer = window.setInterval(() => visible() && load(), POLL_MS)
    // Al instante con Supabase Realtime; el ciclo de arriba queda de respaldo.
    // Cada campana usa su propio canal: el administrador tiene dos (menú lateral y barra del celular).
    let channel = null
    try {
      channel = supabase
        ?.channel(`avisos-${Math.random().toString(36).slice(2)}`)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'notifications' },
          () => visible() && load(),
        )
        .subscribe()
    } catch {
      channel = null // sin tiempo real: el ciclo de 20 s sigue funcionando
    }
    return () => {
      window.clearInterval(timer)
      if (channel) supabase.removeChannel(channel)
    }
  }, [load])

  const unread = items.filter((item) => !item.read_at)
  const toggle = () => {
    const next = !open
    setOpen(next)
    if (next && unread.length) {
      markNotificationsRead(unread.map((item) => item.id)).catch(() => {})
      setItems((current) => current.map((item) => ({ ...item, read_at: item.read_at || new Date().toISOString() })))
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-label={unread.length ? `Avisos: ${unread.length} sin leer` : 'Avisos'}
        className="relative grid h-11 w-11 place-items-center rounded-full border border-[#e4c88a]/30 text-[#e4c88a]"
      >
        <Bell size={18} aria-hidden="true" />
        {unread.length > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#e4c88a] px-1 text-[11px] font-extrabold text-[#121212]">
            {unread.length > 9 ? '9+' : unread.length}
          </span>
        )}
      </button>
      {open && (
        <div className="notif-panel fixed inset-x-3 top-16 z-50 max-h-[70vh] overflow-y-auto rounded-3xl bg-[#121212] p-4 text-left text-[#f7f2ea] shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96">
          <div className="flex items-center justify-between">
            <p className="font-serif text-xl font-bold italic text-[#e4c88a]">Avisos</p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar avisos"
              className="grid h-11 w-11 place-items-center"
            >
              <X size={18} />
            </button>
          </div>
          {!items.length && <p className="py-6 text-center text-sm text-[#b9ae9c]">No tienes avisos todavía.</p>}
          <ul className="mt-1 space-y-2">
            {items.map((item) => {
              const wa = forSalon
                ? whatsapp(item.phone, `Hola, te escribimos de Hair Style sobre tu cita: ${item.body}`)
                : ''
              return (
                <li
                  key={item.id}
                  className={`rounded-2xl p-3 ${item.read_at ? 'bg-[#1d1b18]' : 'bg-[#2a251d] ring-1 ring-[#e4c88a]/40'}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false)
                      onOpen?.(item)
                    }}
                    className="block w-full text-left"
                  >
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="font-extrabold">{item.title}</span>
                      <span className="shrink-0 text-[11px] text-[#b9ae9c]">{ago(item.created_at)}</span>
                    </span>
                    <span className="mt-1 block text-sm text-[#d9cfbe]">{item.body}</span>
                  </button>
                  {wa && (
                    <a
                      href={wa}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#e4c88a]/40 px-3 text-sm font-bold text-[#e4c88a]"
                    >
                      <MessageCircle size={16} aria-hidden="true" /> Avisar por WhatsApp
                    </a>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
