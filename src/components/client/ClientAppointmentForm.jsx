import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, CalendarCheck, Check, Clock, Plus, Zap } from 'lucide-react'
import { getServiceDurationMinutes } from '../../utils/serviceRules'
import {
  addBusinessDays,
  BUSINESS_TIME_ZONE,
  dateAtBusinessNoon,
  getBusinessDateKey,
  getBusinessWeekday,
} from '../../utils/businessTime'

const ANY = 'any'
const STEPS = ['Servicio', 'Con quién', 'Día y hora', 'Revisar']
const HAIR = [
  { id: 'corto', label: 'Corto', hint: 'Arriba de las orejas o al mentón', length: 10 },
  { id: 'medio', label: 'A los hombros', hint: 'Hasta los hombros', length: 22 },
  { id: 'largo', label: 'Largo', hint: 'Más abajo de los hombros', length: 36 },
]
const hairLabel = (id) => HAIR.find((item) => item.id === id)?.label || ''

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
const money = (value) => `$${Number(value || 0).toLocaleString('es-CO')}`

const durationLabel = (minutes) => {
  if (minutes < 60) return `unos ${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (!rest) return hours === 1 ? 'unos 60 min' : `unas ${hours} horas`
  return `unas ${hours} h ${rest} min`
}
const priceLabel = (item) =>
  item?.priceMode === 'segun_cabello'
    ? 'Precio según tu cabello'
    : Number(item?.price) > 0
      ? money(item.price)
      : 'Precio en el salón'

const offers = (member, service) => !member?.service_types?.length || member.service_types.includes(service)

// Silueta simple para elegir el largo del cabello.
function HairIcon({ length, on }) {
  const color = on ? '#e4c88a' : '#8b5e3c'
  return (
    <svg viewBox="0 0 48 56" className="h-12 w-11" aria-hidden="true">
      <circle cx="24" cy="18" r="9" fill="none" stroke={color} strokeWidth="2.5" />
      <path
        d={`M13 18 Q13 6 24 6 Q35 6 35 18 L35 ${12 + length} M13 18 L13 ${12 + length}`}
        fill="none"
        stroke={color}
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path d="M12 54 Q24 40 36 54" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}

function Progress({ step, onBack }) {
  return (
    <div className="flex items-center gap-3">
      {step > 1 ? (
        <button
          type="button"
          onClick={onBack}
          aria-label="Volver al paso anterior"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white"
        >
          <ArrowLeft size={20} />
        </button>
      ) : null}
      <ol className="flex flex-1 gap-1.5" aria-label={`Paso ${step} de ${STEPS.length}`}>
        {STEPS.map((label, index) => (
          <li key={label} className="flex-1">
            <span className={`block h-1.5 rounded-full ${index < step ? 'bg-[#121212]' : 'bg-[#e2d8c8]'}`} />
            <span
              className={`mt-1 block text-center text-[11px] font-bold ${index + 1 === step ? 'text-[#121212]' : 'text-[#9a917f]'}`}
            >
              {label}
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}

const primaryButton =
  'flex h-[58px] w-full items-center justify-center gap-2 rounded-2xl bg-[#121212] text-[17px] font-extrabold text-[#e4c88a] disabled:opacity-40'

// Pedir cita en 4 pasos: 1) qué servicio, 2) con quién, 3) día y hora, 4) revisar y confirmar.
// Nada viene marcado de antemano: el cliente elige cada cosa con un toque.
export default function ClientAppointmentForm({
  customer,
  serviceTypes,
  serviceCatalog = [],
  loadAvailability,
  loadStaff,
  onSubmit,
  onSaveGender,
  loading,
  message,
}) {
  const todayKey = getBusinessDateKey()
  const [step, setStep] = useState(1)
  const [serviceType, setServiceType] = useState('')
  const [hairLength, setHairLength] = useState('')
  const [note, setNote] = useState('')
  const [showNote, setShowNote] = useState(false)
  const [who, setWho] = useState('')
  const [selectedDate, setSelectedDate] = useState(() => dateAtBusinessNoon(todayKey))
  const [slots, setSlots] = useState([])
  const [selectedSlot, setSelectedSlot] = useState(null)
  const [availabilityLoading, setAvailabilityLoading] = useState(false)
  const [availabilityError, setAvailabilityError] = useState('')
  const [bookableStaff, setBookableStaff] = useState([])
  const [booked, setBooked] = useState(null)
  const [followUp, setFollowUp] = useState(null)
  const [gender, setGender] = useState(customer?.gender || '')
  const [genderSaving, setGenderSaving] = useState(false)
  const [submitFailed, setSubmitFailed] = useState(false)
  const loadRef = useRef(loadAvailability)
  const topRef = useRef(null)
  // Evita que un doble o triple toque cree varias citas.
  const sendingRef = useRef(false)
  loadRef.current = loadAvailability

  useEffect(() => setGender(customer?.gender || ''), [customer?.gender])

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

  const catalog = useMemo(() => {
    const names = serviceTypes?.length ? serviceTypes : serviceCatalog.map((item) => item.name)
    const byName = new Map(serviceCatalog.map((item) => [item.name, item]))
    return names
      .map((name) => byName.get(name) || { name, audience: 'todos', priceMode: 'fijo', price: 0, description: '' })
      .sort((a, b) => (a.name === 'Otro') - (b.name === 'Otro'))
  }, [serviceTypes, serviceCatalog])

  // «Para ti» primero según el sexo; nadie queda sin ver los demás servicios.
  const groups = useMemo(() => {
    if (gender !== 'hombre' && gender !== 'mujer') return [{ title: 'Servicios', items: catalog }]
    const forYou = catalog.filter((item) => item.audience === gender || item.audience === 'todos')
    const others = catalog.filter((item) => !forYou.includes(item))
    return [{ title: 'Para ti', items: forYou }, ...(others.length ? [{ title: 'Más servicios', items: others }] : [])]
  }, [catalog, gender])

  const service = catalog.find((item) => item.name === serviceType) || null
  const needsHair = service?.priceMode === 'segun_cabello'
  const isOther = serviceType === 'Otro'
  const serviceReady = Boolean(service) && (!needsHair || hairLength) && (!isOther || note.trim().length >= 3)
  const staffForService = bookableStaff.filter((member) => offers(member, serviceType))
  const chosen = bookableStaff.find((member) => member.id === who) || null
  const durationMinutes = serviceType ? getServiceDurationMinutes(serviceType, serviceCatalog) : 0

  const dateOptions = useMemo(
    () =>
      Array.from({ length: 15 }, (_, index) => dateAtBusinessNoon(addBusinessDays(todayKey, index)))
        .filter((date) => getBusinessWeekday(dayKey(date)) !== 0)
        .slice(0, 12),
    [todayKey],
  )

  // Al elegir día, las horas se cargan solas.
  useEffect(() => {
    if (step !== 3 || !serviceType) return undefined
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

  const goTo = (next) => {
    setStep(next)
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const pickService = (name) => {
    if (name === serviceType) return
    setServiceType(name)
    setHairLength('')
    setShowNote(false)
    if (name !== 'Otro') setNote('')
    if (
      who &&
      who !== ANY &&
      !offers(
        bookableStaff.find((member) => member.id === who),
        name,
      )
    )
      setWho('')
  }

  const reset = (nextFollowUp = null) => {
    setBooked(null)
    setServiceType('')
    setHairLength('')
    setNote('')
    setShowNote(false)
    setWho('')
    setSelectedSlot(null)
    setFollowUp(nextFollowUp)
    if (nextFollowUp) setSelectedDate(nextFollowUp.date)
    goTo(1)
  }

  const saveGender = async (value) => {
    setGenderSaving(true)
    try {
      await onSaveGender?.(value)
      setGender(value)
    } finally {
      setGenderSaving(false)
    }
  }

  const submitAppointment = async () => {
    if (!selectedSlot || sendingRef.current) return
    sendingRef.current = true
    setSubmitFailed(false)
    try {
      const ok = await onSubmit({
        customerId: customer?.id,
        clientName: customer?.name,
        serviceType,
        staffId: selectedSlot.staff_id,
        appointmentDate: selectedSlot.slot,
        hairLength: needsHair ? hairLength : null,
        clientNote: note.trim() || null,
      })
      if (ok) {
        const end = new Date(new Date(selectedSlot.slot).getTime() + durationMinutes * 60000)
        setBooked({
          serviceType,
          staffName: selectedSlot.staff_name || chosen?.name || '',
          staffId: selectedSlot.staff_id,
          date: selectedDate,
          slot: selectedSlot.slot,
          end,
        })
        setSelectedSlot(null)
        topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      } else {
        setSubmitFailed(true)
      }
    } finally {
      sendingRef.current = false
    }
  }

  // Al agregar otro servicio, solo se muestran horas desde que termina la cita anterior.
  const visibleSlots =
    followUp && dayKey(selectedDate) === dayKey(followUp.date)
      ? slots.filter((slot) => new Date(slot.slot) >= followUp.notBefore)
      : slots
  const freeSlots = visibleSlots.filter((slot) => slot.available)
  const whoName = chosen ? chosen.name : 'quien esté libre'

  // Pregunta única: ordena los servicios. Quien no responde ve todos por igual.
  if (customer && onSaveGender && !gender) {
    return (
      <section ref={topRef} className="rounded-[2rem] bg-[#f7f2ea] p-5 text-left text-[#121212] sm:p-6">
        <h3 className="font-serif text-3xl font-bold italic leading-tight">Antes de empezar</h3>
        <p className="mt-2 text-[16px] text-[#3f3a33]">
          Una sola pregunta para mostrarte primero los servicios que más se piden.
        </p>
        <p className="mt-5 text-lg font-extrabold">¿Eres…?</p>
        <div className="mt-3 grid gap-3">
          {[
            ['hombre', 'Hombre'],
            ['mujer', 'Mujer'],
            ['sin_dato', 'Prefiero no responder'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              disabled={genderSaving}
              onClick={() => saveGender(value)}
              className="min-h-[56px] rounded-2xl border-2 border-[#e2d8c8] bg-white px-4 text-left text-[17px] font-extrabold disabled:opacity-50"
            >
              {label}
            </button>
          ))}
        </div>
      </section>
    )
  }

  if (booked) {
    return (
      <section ref={topRef} className="rounded-[2rem] bg-[#f7f2ea] p-5 text-left text-[#121212] sm:p-6">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-[#121212] text-[#e4c88a]">
          <CalendarCheck size={28} />
        </span>
        <h3 className="mt-4 font-serif text-3xl font-bold italic leading-tight">¡Cita pedida!</h3>
        <p className="mt-2 text-[16px] leading-relaxed text-[#3f3a33]">
          <b>{booked.serviceType}</b>
          {booked.staffName ? ` con ${booked.staffName}` : ''}, {longDay(booked.date)} a las {hourLabel(booked.slot)}
        </p>
        {message && <p className="mt-2 rounded-xl bg-white p-3 text-[15px] font-bold text-[#8b5e3c]">{message}</p>}
        <p className="mt-6 text-lg font-extrabold">¿Te haces algo más ese mismo día?</p>
        <p className="mt-1 text-[15px] text-[#5a534a]">
          Te buscamos hora desde las {hourLabel(booked.end.toISOString())}, cuando termina esta cita.
        </p>
        <div className="mt-4 grid gap-3">
          <button
            type="button"
            className={primaryButton}
            onClick={() => reset({ date: booked.date, notBefore: booked.end, staffName: booked.staffName })}
          >
            <Plus size={20} /> Sí, agregar otro servicio
          </button>
          <button
            type="button"
            onClick={() => reset(null)}
            className="h-[52px] w-full rounded-2xl border-2 border-[#121212]/15 text-[16px] font-extrabold"
          >
            No, eso es todo
          </button>
        </div>
      </section>
    )
  }

  return (
    <section ref={topRef} className="scroll-mt-4 rounded-[2rem] bg-[#f7f2ea] p-5 text-left text-[#121212] sm:p-6">
      <Progress step={step} onBack={() => goTo(step - 1)} />

      {followUp && (
        <p className="mt-4 rounded-2xl bg-white p-3 text-[15px] text-[#3f3a33]">
          Agregando otro servicio para el {longDay(followUp.date)}, desde las{' '}
          <b>{hourLabel(followUp.notBefore.toISOString())}</b>.{' '}
          <button type="button" onClick={() => reset(null)} className="font-bold text-[#8b5e3c] underline">
            Cancelar
          </button>
        </p>
      )}

      {step === 1 && (
        <div className="mt-5">
          <h3 className="font-serif text-3xl font-bold italic leading-tight">¿Qué te vas a hacer?</h3>
          <p className="mt-2 text-[15px] text-[#5a534a]">Toca un servicio para elegirlo.</p>
          {groups.map((group) => (
            <div key={group.title} className="mt-5">
              {groups.length > 1 && <h4 className="mb-2 text-base font-extrabold text-[#5a534a]">{group.title}</h4>}
              <div className="grid gap-2.5">
                {group.items.map((item) => {
                  const on = item.name === serviceType
                  return (
                    <div key={item.name}>
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => pickService(item.name)}
                        className={`flex w-full items-start gap-3 rounded-[20px] border-2 p-4 text-left transition ${
                          on ? 'border-[#121212] bg-[#121212] text-[#f7f2ea]' : 'border-[#e2d8c8] bg-white'
                        }`}
                      >
                        <span
                          className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 ${
                            on ? 'border-[#e4c88a] bg-[#e4c88a] text-[#121212]' : 'border-[#cbbfa9]'
                          }`}
                        >
                          {on && <Check size={16} strokeWidth={3} />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[18px] font-extrabold leading-tight">{item.name}</span>
                          {item.description && (
                            <span
                              className={`mt-1 block text-[14px] leading-snug ${on ? 'text-[#f7f2ea]/80' : 'text-[#5a534a]'}`}
                            >
                              {item.description}
                            </span>
                          )}
                          <span
                            className={`mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[14px] font-bold ${on ? 'text-[#e4c88a]' : 'text-[#8b5e3c]'}`}
                          >
                            <span className="inline-flex items-center gap-1">
                              <Clock size={14} /> {durationLabel(getServiceDurationMinutes(item.name, serviceCatalog))}
                            </span>
                            <span>{priceLabel(item)}</span>
                          </span>
                        </span>
                      </button>

                      {on && needsHair && (
                        <div className="mt-2 rounded-[20px] border-2 border-[#121212] bg-white p-4">
                          <p className="text-[16px] font-extrabold">¿Cómo tienes el cabello?</p>
                          <div className="mt-3 grid grid-cols-3 gap-2">
                            {HAIR.map((option) => {
                              const picked = hairLength === option.id
                              return (
                                <button
                                  key={option.id}
                                  type="button"
                                  aria-pressed={picked}
                                  onClick={() => setHairLength(option.id)}
                                  className={`flex flex-col items-center rounded-2xl border-2 px-1 py-2 ${
                                    picked ? 'border-[#121212] bg-[#121212] text-[#f7f2ea]' : 'border-[#e2d8c8]'
                                  }`}
                                >
                                  <HairIcon length={option.length} on={picked} />
                                  <span className="mt-1 text-[14px] font-extrabold leading-tight">{option.label}</span>
                                </button>
                              )
                            })}
                          </div>
                          <p className="mt-3 text-[14px] leading-snug text-[#5a534a]">
                            El precio depende del largo y la cantidad de cabello. Te lo dicen en el salón
                            <b> antes de empezar</b>, sin compromiso.
                          </p>
                        </div>
                      )}

                      {on && isOther && (
                        <label className="mt-2 block rounded-[20px] border-2 border-[#121212] bg-white p-4 text-[16px] font-extrabold">
                          Cuéntanos qué quieres
                          <textarea
                            value={note}
                            maxLength={300}
                            onChange={(event) => setNote(event.target.value)}
                            rows={3}
                            placeholder="Ej: mechas, uñas, depilación…"
                            className="mt-2 w-full rounded-xl border-2 border-[#e2d8c8] px-3 py-2 text-base font-normal outline-none focus:border-[#8b5e3c]"
                          />
                        </label>
                      )}

                      {on && !isOther && (
                        <div className="mt-2 px-1">
                          {showNote ? (
                            <label className="block text-[15px] font-bold">
                              Nota para el salón (opcional)
                              <textarea
                                value={note}
                                maxLength={300}
                                onChange={(event) => setNote(event.target.value)}
                                rows={2}
                                className="mt-1 w-full rounded-xl border-2 border-[#e2d8c8] bg-white px-3 py-2 text-base font-normal outline-none focus:border-[#8b5e3c]"
                              />
                            </label>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setShowNote(true)}
                              className="text-[15px] font-bold text-[#8b5e3c] underline"
                            >
                              + Agregar una nota para el salón
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
          <div className="sticky bottom-3 mt-6">
            <button
              type="button"
              disabled={!serviceReady}
              onClick={() => goTo(2)}
              className={`${primaryButton} shadow-xl`}
            >
              {!service
                ? 'Elige un servicio'
                : needsHair && !hairLength
                  ? 'Dinos cómo tienes el cabello'
                  : isOther && note.trim().length < 3
                    ? 'Cuéntanos qué quieres'
                    : 'Seguir: con quién'}{' '}
              {serviceReady && <ArrowRight size={18} />}
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="mt-5">
          <h3 className="font-serif text-3xl font-bold italic leading-tight">¿Con quién?</h3>
          <p className="mt-2 text-[15px] text-[#5a534a]">
            Ellos hacen <b>{serviceType}</b>. Toca a la persona.
          </p>
          {staffForService.length ? (
            <div className="mt-5 grid gap-3">
              {staffForService.map((member) => {
                const on = who === member.id
                return (
                  <button
                    type="button"
                    key={member.id}
                    aria-pressed={on}
                    onClick={() => setWho(member.id)}
                    className={`flex w-full items-center gap-4 rounded-[22px] border-2 p-4 text-left transition ${
                      on ? 'border-[#121212] bg-[#121212] text-[#f7f2ea]' : 'border-[#e2d8c8] bg-white'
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
                    <span className="min-w-0 flex-1 text-[19px] font-extrabold">{member.name}</span>
                    <span
                      className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${on ? 'bg-[#e4c88a] text-[#121212]' : 'invisible'}`}
                    >
                      <Check size={16} strokeWidth={3} />
                    </span>
                  </button>
                )
              })}
              {staffForService.length > 1 && (
                <button
                  type="button"
                  aria-pressed={who === ANY}
                  onClick={() => setWho(ANY)}
                  className={`flex h-[56px] w-full items-center justify-center gap-2 rounded-2xl text-[16px] font-bold ${
                    who === ANY
                      ? 'border-2 border-[#121212] bg-[#121212] text-[#e4c88a]'
                      : 'border-2 border-dashed border-[#cbbfa9] text-[#5a534a]'
                  }`}
                >
                  <Zap size={18} /> Me da igual: el primero libre
                </button>
              )}
            </div>
          ) : (
            <p className="mt-5 rounded-2xl bg-white p-4 text-[15px] font-bold text-[#5a534a]">
              Por ahora nadie del salón tiene este servicio en la agenda. Escríbenos o elige otro servicio.
            </p>
          )}
          <button type="button" disabled={!who} onClick={() => goTo(3)} className={`${primaryButton} mt-6`}>
            {who ? `Seguir: día y hora con ${whoName}` : 'Elige con quién'} {who && <ArrowRight size={18} />}
          </button>
        </div>
      )}

      {step === 3 && (
        <div className="mt-5 space-y-5">
          <h3 className="font-serif text-3xl font-bold italic leading-tight">¿Qué día y a qué hora?</h3>
          <div>
            <h4 className="text-base font-extrabold">Día</h4>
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
                    className={`flex w-16 shrink-0 flex-col items-center rounded-2xl border-2 py-2 ${
                      on ? 'border-[#121212] bg-[#121212] text-[#e4c88a]' : 'border-[#e2d8c8] bg-white'
                    }`}
                  >
                    <span className="text-[12px] font-bold opacity-80">
                      {dayKey(date) === todayKey ? 'HOY' : weekdayShort(date)}
                    </span>
                    <span className="text-2xl font-extrabold">{dayNumber(date)}</span>
                  </button>
                )
              })}
            </div>
            <p className="mt-1 text-[15px] font-bold capitalize text-[#5a534a]">{longDay(selectedDate)}</p>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-base font-extrabold">Hora</h4>
              <span className="text-[13px] text-[#5a534a]">Las tachadas ya están ocupadas</span>
            </div>
            {availabilityError ? (
              <p role="alert" className="mt-2 rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">
                {availabilityError}
              </p>
            ) : availabilityLoading ? (
              <p role="status" className="mt-2 text-[15px] font-bold text-[#5a534a]">
                Buscando horas libres…
              </p>
            ) : (
              <>
                <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {visibleSlots.map((slot) => {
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
                        className={`h-14 rounded-2xl border-2 text-[16px] font-extrabold transition ${
                          on
                            ? 'border-[#121212] bg-[#121212] text-[#e4c88a]'
                            : slot.available
                              ? 'border-[#e2d8c8] bg-white'
                              : 'cursor-not-allowed border-transparent bg-[#ebe4d8] text-[#9a917f] line-through'
                        }`}
                      >
                        {time}
                      </button>
                    )
                  })}
                </div>
                {!freeSlots.length && (
                  <p className="mt-2 rounded-xl border border-dashed border-[#c9a15c]/50 p-4 text-center text-[15px] font-bold text-[#5a534a]">
                    Ese día ya no quedan horas libres. Toca otro día arriba.
                  </p>
                )}
              </>
            )}
          </div>
          <button type="button" disabled={!selectedSlot} onClick={() => goTo(4)} className={primaryButton}>
            {selectedSlot ? `Seguir: revisar tu cita` : 'Elige una hora'} {selectedSlot && <ArrowRight size={18} />}
          </button>
        </div>
      )}

      {step === 4 && selectedSlot && (
        <div className="mt-5">
          <h3 className="font-serif text-3xl font-bold italic leading-tight">Revisa tu cita</h3>
          <p className="mt-2 text-[15px] text-[#5a534a]">Si algo no está bien, toca «Cambiar».</p>
          <dl className="mt-4 divide-y divide-[#e2d8c8] rounded-[22px] border-2 border-[#121212] bg-white">
            {[
              ['Servicio', serviceType, 1],
              ...(needsHair ? [['Tu cabello', hairLabel(hairLength), 1]] : []),
              ['Con', selectedSlot.staff_name || chosen?.name || 'Quien esté libre', 2],
              ['Día', longDay(selectedDate), 3],
              ['Hora', hourLabel(selectedSlot.slot), 3],
              ['Dura', durationLabel(durationMinutes), null],
              ['Precio', priceLabel(service), null],
              ...(note.trim() ? [['Tu nota', `«${note.trim()}»`, 1]] : []),
            ].map(([label, value, editStep]) => (
              <div key={label} className="flex items-center gap-3 px-4 py-3">
                <dt className="w-24 shrink-0 text-[14px] font-bold text-[#5a534a]">{label}</dt>
                <dd className="min-w-0 flex-1 text-[17px] font-extrabold first-letter:uppercase">{value}</dd>
                {editStep && (
                  <button
                    type="button"
                    onClick={() => goTo(editStep)}
                    className="shrink-0 text-[14px] font-bold text-[#8b5e3c] underline"
                  >
                    Cambiar
                  </button>
                )}
              </div>
            ))}
          </dl>
          {needsHair && (
            <p className="mt-3 text-[14px] text-[#5a534a]">
              El precio exacto te lo dicen en el salón antes de empezar.
            </p>
          )}
          {submitFailed && message && (
            <p role="alert" className="mt-3 rounded-xl bg-[#fbeae6] p-3 text-[15px] font-bold text-[#8a2a1b]">
              {message}
            </p>
          )}
          <button type="button" onClick={submitAppointment} disabled={loading} className={`${primaryButton} mt-5`}>
            {loading ? 'Enviando…' : 'Confirmar cita'}
          </button>
        </div>
      )}
    </section>
  )
}
