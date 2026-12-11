import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Zap } from 'lucide-react'
import { getServiceDurationMinutes } from '../../utils/serviceRules'
import {
  addBusinessDays,
  BUSINESS_TIME_ZONE,
  dateAtBusinessNoon,
  getBusinessDateKey,
  getBusinessWeekday,
} from '../../utils/businessTime'

const ANY = 'any'
const dayKey = (value) => getBusinessDateKey(value)
const weekdayShort = (value) =>
  new Intl.DateTimeFormat('es-CO', { weekday: 'short', timeZone: BUSINESS_TIME_ZONE })
    .format(value)
    .replace('.', '')
    .toUpperCase()
const dayNumber = (value) =>
  new Intl.DateTimeFormat('es-CO', { day: 'numeric', timeZone: BUSINESS_TIME_ZONE }).format(value)
const longDay = (value) =>
  new Intl.DateTimeFormat('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: BUSINESS_TIME_ZONE,
  }).format(value)
const hourLabel = (iso) =>
  new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: BUSINESS_TIME_ZONE })

const offers = (member, service) => !member?.service_types?.length || member.service_types.includes(service)

// Reserva de cita en dos pantallas: 1) con quién, 2) servicio, día y hora.
// Las horas ocupadas (según la duración del servicio) se ven tachadas y no se pueden elegir.
export default function ClientAppointmentForm({
  customer,
  serviceTypes,
  serviceCatalog = [],
  serviceHistory = [],
  loadAvailability,
  loadStaff,
  onSubmit,
  loading,
  message,
}) {
  const todayKey = getBusinessDateKey()
  const [step, setStep] = useState(1)
  const [who, setWho] = useState('')
  const [serviceType, setServiceType] = useState('')
  const [selectedDate, setSelectedDate] = useState(() => dateAtBusinessNoon(todayKey))
  const [slots, setSlots] = useState([])
  const [selectedSlot, setSelectedSlot] = useState(null)
  const [availabilityLoading, setAvailabilityLoading] = useState(false)
  const [availabilityError, setAvailabilityError] = useState('')
  const [bookableStaff, setBookableStaff] = useState([])
  const loadRef = useRef(loadAvailability)
  // Evita que un doble o triple toque cree varias citas.
  const sendingRef = useRef(false)
  loadRef.current = loadAvailability

  useEffect(() => {
    if (!loadStaff) return undefined
    let active = true
    loadStaff()
      .then((rows) => active && setBookableStaff(rows))
      .catch(() => active && setBookableStaff([]))
    return () => {
      active = false
    }
  }, [loadStaff])

  const allServices = useMemo(
    () => (serviceTypes?.length ? serviceTypes : ['Corte', 'Corte + barba', 'Peinado', 'Cepillado']),
    [serviceTypes],
  )
  const chosen = bookableStaff.find((member) => member.id === who) || null
  const services = useMemo(
    () => (chosen ? allServices.filter((name) => offers(chosen, name)) : allServices),
    [allServices, chosen],
  )
  const lastService = serviceHistory[0]
  const durationMinutes = serviceType ? getServiceDurationMinutes(serviceType, serviceCatalog) : 0

  const dateOptions = useMemo(
    () =>
      Array.from({ length: 15 }, (_, index) => dateAtBusinessNoon(addBusinessDays(todayKey, index)))
        .filter((date) => getBusinessWeekday(dayKey(date)) !== 0)
        .slice(0, 12),
    [todayKey],
  )

  // Al elegir servicio o día, las horas se cargan solas.
  useEffect(() => {
    if (step !== 2 || !serviceType) return undefined
    let active = true
    setAvailabilityLoading(true)
    setAvailabilityError('')
    setSelectedSlot(null)
    loadRef
      .current({
        date: dayKey(selectedDate),
        durationMinutes,
        staffId: who && who !== ANY ? who : null,
        serviceType,
      })
      .then((result) => active && setSlots(result))
      .catch((error) => {
        if (!active) return
        setSlots([])
        setAvailabilityError(error.message)
      })
      .finally(() => active && setAvailabilityLoading(false))
    return () => {
      active = false
    }
  }, [step, serviceType, selectedDate, who, durationMinutes])

  const pickWho = (id) => {
    setWho(id)
    const member = bookableStaff.find((item) => item.id === id)
    if (serviceType && member && !offers(member, serviceType)) setServiceType('')
  }

  const goToSchedule = () => {
    if (!serviceType) {
      const fromHistory = lastService && services.includes(lastService.service_type) ? lastService.service_type : ''
      setServiceType(fromHistory || services[0] || '')
    }
    setStep(2)
  }

  const submitAppointment = async () => {
    if (!selectedSlot || sendingRef.current) return
    sendingRef.current = true
    try {
      const ok = await onSubmit({
        customerId: customer?.id,
        clientName: customer?.name,
        serviceType,
        staffId: selectedSlot.staff_id,
        appointmentDate: selectedSlot.slot,
      })
      if (ok) {
        // Listo: se limpia la hora elegida para que no se vuelva a enviar.
        setSelectedSlot(null)
        setStep(1)
      }
    } finally {
      sendingRef.current = false
    }
  }

  const freeSlots = slots.filter((slot) => slot.available)
  const whoName = chosen ? chosen.name : 'quien esté libre'

  return (
    <section className="rounded-[2rem] bg-[#f7f2ea] p-5 text-left text-[#121212] sm:p-6">
      <div className="flex items-center gap-3">
        {step === 2 && (
          <button
            type="button"
            onClick={() => setStep(1)}
            aria-label="Volver a elegir profesional"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white"
          >
            <ArrowLeft size={20} />
          </button>
        )}
        <div className="flex flex-1 gap-1.5" aria-label={`Paso ${step} de 2`}>
          <span className="h-1.5 flex-1 rounded-full bg-[#121212]" />
          <span className={`h-1.5 flex-1 rounded-full ${step === 2 ? 'bg-[#121212]' : 'bg-[#e2d8c8]'}`} />
        </div>
      </div>

      {step === 1 && (
        <div className="mt-5">
          <h3 className="font-serif text-3xl font-bold italic leading-tight">¿Con quién quieres tu cita?</h3>
          <p className="mt-2 text-[15px] text-[#5a534a]">Toca a la persona. Luego eliges servicio y hora.</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {bookableStaff.map((member) => {
              const on = who === member.id
              return (
                <button
                  type="button"
                  key={member.id}
                  aria-pressed={on}
                  onClick={() => pickWho(member.id)}
                  className={`flex w-full items-center gap-4 rounded-[22px] border p-4 text-left transition ${
                    on
                      ? 'scale-[1.01] border-[#121212] bg-[#121212] text-[#f7f2ea] shadow-xl'
                      : 'border-[#e2d8c8] bg-white'
                  }`}
                >
                  <span
                    className={`grid h-14 w-14 shrink-0 place-items-center rounded-2xl font-serif text-3xl font-bold italic ${
                      on
                        ? 'bg-gradient-to-br from-[#e4c88a] to-[#a87d3f] text-[#121212]'
                        : 'bg-[#efe6d8] text-[#8b5e3c]'
                    }`}
                  >
                    {member.name.charAt(0)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-extrabold">{member.name}</span>
                    <span className="mt-1.5 flex flex-wrap gap-1.5">
                      {(member.service_types?.length ? member.service_types : ['Todos los servicios']).map((name) => (
                        <span
                          key={name}
                          className={`rounded-full px-2 py-1 text-[11px] font-bold ${on ? 'bg-[#e4c88a]/15 text-[#e4c88a]' : 'bg-[#f3ede3] text-[#5a534a]'}`}
                        >
                          {name}
                        </span>
                      ))}
                    </span>
                  </span>
                  <span
                    className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${on ? 'bg-[#e4c88a] text-[#121212]' : 'invisible'}`}
                  >
                    <Check size={16} strokeWidth={3} />
                  </span>
                </button>
              )
            })}
          </div>
          <button
            type="button"
            aria-pressed={who === ANY}
            onClick={() => pickWho(ANY)}
            className={`mt-3 flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl text-[15px] font-bold ${
              who === ANY
                ? 'border border-[#121212] bg-[#121212] text-[#e4c88a]'
                : 'border-[1.5px] border-dashed border-[#cbbfa9] text-[#5a534a]'
            }`}
          >
            <Zap size={18} /> Me da igual: el primero libre
          </button>
          <button
            type="button"
            disabled={!who}
            onClick={goToSchedule}
            className="mt-6 flex h-[58px] w-full items-center justify-center gap-2 rounded-2xl bg-[#121212] text-[17px] font-extrabold text-[#e4c88a] disabled:opacity-40"
          >
            {who ? `Seguir con ${whoName}` : 'Elige con quién'} <ArrowRight size={18} />
          </button>
        </div>
      )}

      {step === 2 && (
        <div className="mt-5 space-y-5">
          <div>
            <h3 className="font-serif text-2xl font-bold italic">¿Qué te haces?</h3>
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {services.map((name) => (
                <button
                  type="button"
                  key={name}
                  aria-pressed={serviceType === name}
                  onClick={() => setServiceType(name)}
                  className={`flex shrink-0 flex-col items-start rounded-2xl border px-3.5 py-2.5 ${
                    serviceType === name ? 'border-[#121212] bg-[#121212] text-[#e4c88a]' : 'border-[#e2d8c8] bg-white'
                  }`}
                >
                  <span className="text-sm font-extrabold">{name}</span>
                  <span className="text-[11px] opacity-75">{getServiceDurationMinutes(name, serviceCatalog)} min</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <h4 className="font-sans text-base font-extrabold">¿Qué día?</h4>
            <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
              {dateOptions.map((date) => {
                const on = dayKey(date) === dayKey(selectedDate)
                return (
                  <button
                    type="button"
                    key={dayKey(date)}
                    aria-pressed={on}
                    aria-label={longDay(date)}
                    onClick={() => setSelectedDate(date)}
                    className={`flex w-14 shrink-0 flex-col items-center rounded-2xl border py-2 ${
                      on ? 'border-[#c9a15c] bg-[#e4c88a]' : 'border-[#e2d8c8] bg-white'
                    }`}
                  >
                    <span className="text-[11px] font-bold opacity-70">
                      {dayKey(date) === todayKey ? 'HOY' : weekdayShort(date)}
                    </span>
                    <span className="text-xl font-extrabold">{dayNumber(date)}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between">
              <h4 className="font-sans text-base font-extrabold">¿A qué hora vienes?</h4>
              <span className="text-xs text-[#5a534a]">Tachadas = ocupadas</span>
            </div>
            {availabilityError ? (
              <p role="alert" className="mt-2 rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">
                {availabilityError}
              </p>
            ) : availabilityLoading ? (
              <p role="status" className="mt-2 text-sm font-bold text-[#5a534a]">
                Buscando horas…
              </p>
            ) : (
              <>
                <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {slots.map((slot) => {
                    const on = selectedSlot?.slot === slot.slot
                    const time = hourLabel(slot.slot)
                    return (
                      <button
                        type="button"
                        key={slot.slot}
                        disabled={!slot.available}
                        aria-pressed={on}
                        aria-label={slot.available ? `${time} libre` : `${time} ocupada`}
                        onClick={() => setSelectedSlot(slot)}
                        className={`h-12 rounded-2xl border text-sm font-extrabold transition ${
                          on
                            ? 'border-[#121212] bg-[#121212] text-[#e4c88a]'
                            : slot.available
                              ? 'border-[#e2d8c8] bg-white hover:border-[#c9a15c]'
                              : 'cursor-not-allowed border-transparent bg-[#ebe4d8] text-[#9a917f] line-through'
                        }`}
                      >
                        {time.replace(' a. m.', '').replace(' p. m.', '')}
                      </button>
                    )
                  })}
                </div>
                {!freeSlots.length && (
                  <p className="mt-2 rounded-xl border border-dashed border-[#c9a15c]/50 p-4 text-center text-sm font-bold text-[#5a534a]">
                    Ese día ya no quedan horas libres. Prueba con otro día.
                  </p>
                )}
              </>
            )}
          </div>

          {message && (
            <p role="status" className="rounded-xl bg-white p-3 text-sm font-bold text-[#8b5e3c]">
              {message}
            </p>
          )}

          <div>
            <div className="flex items-center justify-between px-1 pb-2 text-sm">
              <span className="text-[#5a534a]">
                {serviceType} · {longDay(selectedDate)}
                {selectedSlot ? ` · ${hourLabel(selectedSlot.slot)}` : ''}
                {selectedSlot?.staff_name && who === ANY ? ` · con ${selectedSlot.staff_name}` : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={submitAppointment}
              disabled={!selectedSlot || loading}
              className="flex h-[58px] w-full items-center justify-center gap-2 rounded-2xl bg-[#121212] text-[17px] font-extrabold text-[#e4c88a] disabled:opacity-40"
            >
              {loading
                ? 'Enviando…'
                : selectedSlot
                  ? `Pedir cita a las ${hourLabel(selectedSlot.slot)}`
                  : 'Elige una hora'}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
