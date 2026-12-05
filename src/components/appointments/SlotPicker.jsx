import { useEffect, useMemo, useRef, useState } from 'react'
import {
  addBusinessDays,
  BUSINESS_TIME_ZONE,
  dateAtBusinessNoon,
  getBusinessDateKey,
  getBusinessWeekday,
} from '../../utils/businessTime'

const weekdayShort = (value) =>
  new Intl.DateTimeFormat('es-CO', { weekday: 'short', timeZone: BUSINESS_TIME_ZONE })
    .format(value)
    .replace('.', '')
    .toUpperCase()
const dayNumber = (value) =>
  new Intl.DateTimeFormat('es-CO', { day: 'numeric', timeZone: BUSINESS_TIME_ZONE }).format(value)
const hourLabel = (iso) =>
  new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: BUSINESS_TIME_ZONE })

// Elegir día y hora libre de un profesional (para proponer un cambio de hora).
export default function SlotPicker({
  loadAvailability,
  staffId,
  serviceType,
  durationMinutes = 60,
  initialDate,
  onPick,
  dark = false,
}) {
  const todayKey = getBusinessDateKey()
  const [selectedDate, setSelectedDate] = useState(() =>
    dateAtBusinessNoon(initialDate ? getBusinessDateKey(new Date(initialDate)) : todayKey),
  )
  const [slots, setSlots] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [picked, setPicked] = useState('')
  const loadRef = useRef(loadAvailability)
  loadRef.current = loadAvailability

  const days = useMemo(
    () =>
      Array.from({ length: 16 }, (_, index) => dateAtBusinessNoon(addBusinessDays(todayKey, index)))
        .filter((date) => getBusinessWeekday(getBusinessDateKey(date)) !== 0)
        .slice(0, 12),
    [todayKey],
  )

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    setPicked('')
    loadRef
      .current({ date: getBusinessDateKey(selectedDate), durationMinutes, staffId: staffId || null, serviceType: null })
      .then((rows) => active && setSlots(rows))
      .catch((loadError) => active && (setSlots([]), setError(loadError.message)))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [selectedDate, staffId, serviceType, durationMinutes])

  const soon = Date.now() + 2 * 60 * 60 * 1000
  const base = dark ? 'border-[#f7f2ea]/15 bg-[#1d1b18] text-[#f7f2ea]' : 'border-[#e2d8c8] bg-white'
  return (
    <div className="space-y-3">
      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Día">
        {days.map((date) => {
          const on = getBusinessDateKey(date) === getBusinessDateKey(selectedDate)
          return (
            <button
              type="button"
              key={getBusinessDateKey(date)}
              aria-pressed={on}
              onClick={() => setSelectedDate(date)}
              className={`flex w-14 shrink-0 flex-col items-center rounded-2xl border py-2 ${on ? 'border-[#c9a15c] bg-[#e4c88a] text-[#121212]' : base}`}
            >
              <span className="text-[11px] font-bold opacity-70">
                {getBusinessDateKey(date) === todayKey ? 'HOY' : weekdayShort(date)}
              </span>
              <span className="text-lg font-extrabold">{dayNumber(date)}</span>
            </button>
          )
        })}
      </div>
      {error ? (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">
          {error}
        </p>
      ) : loading ? (
        <p role="status" className="text-sm font-bold opacity-70">
          Buscando horas…
        </p>
      ) : (
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {slots.map((slot) => {
            const free = slot.available && new Date(slot.slot).getTime() > soon
            const on = picked === slot.slot
            return (
              <button
                type="button"
                key={slot.slot}
                disabled={!free}
                aria-pressed={on}
                onClick={() => setPicked(slot.slot)}
                className={`h-11 rounded-xl border text-sm font-extrabold ${
                  on
                    ? 'border-[#e4c88a] bg-[#e4c88a] text-[#121212]'
                    : free
                      ? base
                      : 'cursor-not-allowed border-transparent bg-black/10 opacity-40 line-through'
                }`}
              >
                {hourLabel(slot.slot).replace(' a. m.', '').replace(' p. m.', '')}
              </button>
            )
          })}
        </div>
      )}
      <button
        type="button"
        disabled={!picked}
        onClick={() => onPick(picked)}
        className={`h-12 w-full rounded-2xl font-extrabold disabled:opacity-40 ${dark ? 'bg-[#e4c88a] text-[#121212]' : 'bg-[#121212] text-[#e4c88a]'}`}
      >
        {picked ? `Proponer ${hourLabel(picked)}` : 'Elige una hora'}
      </button>
    </div>
  )
}
