import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, MessageCircle, Plus } from 'lucide-react'
import SlotPicker from './SlotPicker'
import ReputationChip from './ReputationChip'
import { canCheckIn, checkInFrom, clientDetailsText, isPastDay } from '../../utils/reputation'
import {
  addBusinessDays,
  BUSINESS_TIME_ZONE,
  dateAtBusinessNoon,
  getBusinessDateKey,
  getBusinessWeekday,
} from '../../utils/businessTime'

const formatDay = (value) =>
  new Intl.DateTimeFormat('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: BUSINESS_TIME_ZONE,
  }).format(value)
const weekdayShort = (value) =>
  new Intl.DateTimeFormat('es-CO', { weekday: 'short', timeZone: BUSINESS_TIME_ZONE })
    .format(value)
    .replace('.', '')
    .toUpperCase()
const dayNumber = (value) =>
  new Intl.DateTimeFormat('es-CO', { day: 'numeric', timeZone: BUSINESS_TIME_ZONE }).format(value)
const timeOf = (value) =>
  value.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: BUSINESS_TIME_ZONE })
const sameDay = (left, right) => getBusinessDateKey(left) === getBusinessDateKey(right)
const dateOf = (appointment) => new Date(appointment.date || appointment.appointment_date)

const primaryButton = 'min-h-11 rounded-xl bg-[#121212] px-4 text-sm font-extrabold text-[#e4c88a] disabled:opacity-50'
const secondaryButton =
  'min-h-11 rounded-xl border border-[#d6cbb8] px-4 text-sm font-extrabold text-[#5a534a] disabled:opacity-50'

// Agenda del salón: cada cita muestra el botón de su siguiente paso
// (confirmar → empezar → terminar y cobrar), más "No vino" cuando ya pasó la hora.
export default function VisualAppointmentCalendar({
  appointments,
  onConfirm,
  onReject,
  onStart,
  onComplete,
  onNoShow,
  onArrived,
  reputations = {},
  onWalkIn,
  defaultStaffId = '',
  loadAvailability,
  onResolveCancel,
  onAcceptProposal,
  onPropose,
  actionLoadingId,
  actionError,
}) {
  const todayKey = getBusinessDateKey()
  const [selectedDate, setSelectedDate] = useState(() => dateAtBusinessNoon(todayKey))
  const [staffFilter, setStaffFilter] = useState(defaultStaffId)
  const [picking, setPicking] = useState('')
  useEffect(() => {
    if (defaultStaffId) setStaffFilter(defaultStaffId)
  }, [defaultStaffId])

  const days = useMemo(
    () =>
      Array.from({ length: 16 }, (_, index) => dateAtBusinessNoon(addBusinessDays(todayKey, index))).filter(
        (date) => getBusinessWeekday(getBusinessDateKey(date)) !== 0,
      ),
    [todayKey],
  )

  const staffOptions = useMemo(
    () => [...new Map(appointments.filter((item) => item.staffId).map((item) => [item.staffId, item.staffName]))],
    [appointments],
  )

  const pendingRequests = useMemo(
    () =>
      appointments
        .filter((item) => item.status === 'Pendiente' && getBusinessDateKey(dateOf(item)) >= todayKey)
        .sort((left, right) => dateOf(left) - dateOf(right)),
    [appointments, todayKey],
  )

  const visibleAppointments = useMemo(
    () =>
      appointments
        .filter((item) => sameDay(dateOf(item), selectedDate) && (!staffFilter || item.staffId === staffFilter))
        .sort((left, right) => dateOf(left) - dateOf(right)),
    [appointments, selectedDate, staffFilter],
  )

  const chip = (on) =>
    `flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm font-bold ${
      on ? 'border border-[#121212] bg-[#121212] text-[#e4c88a]' : 'border border-[#e2d8c8] bg-white text-[#5a534a]'
    }`

  return (
    <section className="space-y-4 text-left">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-serif text-[32px] font-bold italic leading-tight">Agenda</h2>
        {onWalkIn && (
          <button
            type="button"
            onClick={onWalkIn}
            className="flex min-h-11 items-center gap-1.5 rounded-2xl bg-[#121212] px-4 text-sm font-extrabold text-[#e4c88a]"
          >
            <Plus size={18} aria-hidden="true" /> Llegó sin cita
          </button>
        )}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Día">
        {days.map((date) => {
          const on = sameDay(date, selectedDate)
          return (
            <button
              type="button"
              key={getBusinessDateKey(date)}
              aria-pressed={on}
              aria-label={formatDay(date)}
              onClick={() => setSelectedDate(date)}
              className={`flex w-14 shrink-0 flex-col items-center rounded-2xl border py-2 ${
                on ? 'border-[#c9a15c] bg-[#e4c88a]' : 'border-[#e2d8c8] bg-white'
              }`}
            >
              <span className="text-[11px] font-bold opacity-70">
                {getBusinessDateKey(date) === todayKey ? 'HOY' : weekdayShort(date)}
              </span>
              <span className="text-lg font-extrabold">{dayNumber(date)}</span>
            </button>
          )
        })}
        <label className="relative flex shrink-0 items-center gap-2 rounded-2xl border border-[#e2d8c8] bg-white px-3 text-xs font-bold text-[#5a534a]">
          <CalendarDays size={16} aria-hidden="true" />
          <span className="sr-only">Otra fecha</span>
          <input
            type="date"
            value={getBusinessDateKey(selectedDate)}
            onChange={(event) => event.target.value && setSelectedDate(dateAtBusinessNoon(event.target.value))}
            className="bg-transparent font-bold outline-none"
          />
        </label>
      </div>

      {(staffOptions.length > 0 || defaultStaffId) && (
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Profesional">
          <button
            type="button"
            aria-pressed={!staffFilter}
            onClick={() => setStaffFilter('')}
            className={chip(!staffFilter)}
          >
            Todos
          </button>
          {defaultStaffId && !staffOptions.some(([id]) => id === defaultStaffId) && (
            <button
              type="button"
              aria-pressed={staffFilter === defaultStaffId}
              onClick={() => setStaffFilter(defaultStaffId)}
              className={chip(staffFilter === defaultStaffId)}
            >
              Mis citas
            </button>
          )}
          {staffOptions.map(([id, name]) => (
            <button
              type="button"
              key={id}
              aria-pressed={staffFilter === id}
              onClick={() => setStaffFilter(id)}
              className={chip(staffFilter === id)}
            >
              {name}
            </button>
          ))}
        </div>
      )}

      {pendingRequests.length > 0 && (
        <div className="rounded-2xl bg-[#121212] p-4 text-[#f7f2ea]">
          <p className="text-sm font-bold text-[#e4c88a]">
            {pendingRequests.length === 1
              ? '1 solicitud por confirmar'
              : `${pendingRequests.length} solicitudes por confirmar`}
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {pendingRequests.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setSelectedDate(dateAtBusinessNoon(getBusinessDateKey(dateOf(item))))}
                  className="min-h-11 rounded-full bg-white/10 px-3 text-sm font-semibold hover:bg-white/20"
                >
                  {item.client || item.client_name} ·{' '}
                  {new Intl.DateTimeFormat('es-CO', {
                    weekday: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                    timeZone: BUSINESS_TIME_ZONE,
                  }).format(dateOf(item))}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-sm font-bold text-[#5a534a] first-letter:uppercase">{formatDay(selectedDate)}</p>
      <div className="space-y-2">
        {!visibleAppointments.length && (
          <p className="rounded-2xl border border-dashed border-[#cbbfa9] px-4 py-8 text-center text-sm font-bold text-[#5a534a]">
            No hay citas para este día.
          </p>
        )}
        {visibleAppointments.map((appointment) => {
          const date = dateOf(appointment)
          const loading = actionLoadingId === appointment.id
          const error = actionError?.appointmentId === appointment.id ? actionError.message : ''
          const status = appointment.status
          const pending = status === 'Pendiente'
          const live = status === 'En atención'
          const closed = ['Completada', 'Rechazada', 'Cancelada', 'No asistió'].includes(status)
          return (
            <article
              key={appointment.id}
              className={`rounded-[18px] bg-white p-3.5 ${
                pending
                  ? 'border-[1.5px] border-[#c9a15c]'
                  : live
                    ? 'border-[1.5px] border-[#121212]'
                    : 'border border-[#e2d8c8]'
              } ${closed ? 'opacity-60' : ''}`}
            >
              <div className="flex items-center gap-3">
                <span className="w-[5.5rem] shrink-0 whitespace-nowrap text-[15px] font-extrabold">
                  {timeOf(date)}
                  <span className="block text-[11px] font-bold text-[#5a534a]">
                    {appointment.duration_minutes || 60} min
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">
                    {appointment.client || appointment.client_name} · {appointment.type || appointment.service_type}
                  </span>
                  <span
                    className={`block text-xs font-bold ${pending ? 'text-[#8b5e3c]' : live ? 'text-[#3d5a1e]' : 'text-[#5a534a]'}`}
                  >
                    {appointment.staffName || 'Cualquier profesional'} ·{' '}
                    {pending ? 'por confirmar' : status.toLowerCase()}
                    {appointment.auto_confirmed && !pending ? ' · se confirmó sola' : ''}
                  </span>
                  {clientDetailsText(appointment) && (
                    <span className="mt-0.5 block text-xs text-[#3f3a33]">{clientDetailsText(appointment)}</span>
                  )}
                  {reputations[appointment.customer_id] && !closed && (
                    <span className="mt-1 block">
                      <ReputationChip reputation={reputations[appointment.customer_id]} detailed />
                    </span>
                  )}
                </span>
              </div>
              {appointment.request_state === 'cancelacion' && !closed && (
                <div className="mt-2.5 rounded-xl bg-[#fbeae6] p-3">
                  <p className="text-sm font-bold text-[#8a2a1b]">
                    Pide cancelar{appointment.cancel_reason ? `: "${appointment.cancel_reason}"` : ''}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => onResolveCancel?.(appointment, true)}
                      className={primaryButton}
                    >
                      Aceptar cancelación
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => onResolveCancel?.(appointment, false)}
                      className={secondaryButton}
                    >
                      Mantener cita
                    </button>
                  </div>
                </div>
              )}
              {appointment.request_state === 'cambio' && !closed && appointment.proposed_date && (
                <div className="mt-2.5 rounded-xl bg-[#f3ede3] p-3">
                  <p className="text-sm font-bold text-[#8b5e3c]">
                    {appointment.proposed_by === 'cliente' ? 'El cliente propone ' : 'Propusiste '}
                    {new Intl.DateTimeFormat('es-CO', {
                      weekday: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                      timeZone: BUSINESS_TIME_ZONE,
                    }).format(new Date(appointment.proposed_date))}
                    {appointment.proposed_by === 'salon' ? ' · esperando respuesta' : ''}
                  </p>
                  {appointment.proposed_by === 'cliente' && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => onAcceptProposal?.(appointment)}
                      className={`${primaryButton} mt-2`}
                    >
                      Aceptar nueva hora
                    </button>
                  )}
                </div>
              )}
              {appointment.request_state === 'sin_respuesta' && !closed && (
                <p className="mt-2.5 rounded-xl bg-[#f3ede3] p-3 text-sm font-bold text-[#8b5e3c]">
                  No respondió al cambio de hora: llámalo o escríbele.
                </p>
              )}
              {!closed && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {pending && (
                    <>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => onConfirm(appointment)}
                        className={primaryButton}
                      >
                        {loading ? 'Guardando…' : 'Confirmar'}
                      </button>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => onReject(appointment.id)}
                        className={secondaryButton}
                      >
                        Rechazar
                      </button>
                    </>
                  )}
                  {status === 'Confirmada' && onArrived && canCheckIn(appointment) && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => onArrived(appointment)}
                      className={primaryButton}
                    >
                      Llegó
                    </button>
                  )}
                  {status === 'Confirmada' && !canCheckIn(appointment) && !isPastDay(appointment) && (
                    <span className="self-center text-sm font-bold text-[#5a534a]">
                      «Llegó» se activa desde las{' '}
                      {checkInFrom(appointment).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })}
                    </span>
                  )}
                  {(status === 'En espera' || (status === 'Confirmada' && canCheckIn(appointment))) && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => onStart(appointment)}
                      className={primaryButton}
                    >
                      {loading ? 'Iniciando…' : status === 'En espera' ? 'Ya llegó: empezar' : 'Empezar'}
                    </button>
                  )}
                  {status === 'Confirmada' && onNoShow && date < new Date() && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => onNoShow(appointment)}
                      className={secondaryButton}
                    >
                      No vino
                    </button>
                  )}
                  {['Pendiente', 'Confirmada'].includes(status) &&
                    onPropose &&
                    loadAvailability &&
                    appointment.request_state !== 'cancelacion' && (
                      <button
                        type="button"
                        onClick={() => setPicking(picking === appointment.id ? '' : appointment.id)}
                        className={secondaryButton}
                      >
                        Proponer otra hora
                      </button>
                    )}
                  {appointment.phone && (
                    <a
                      href={`https://wa.me/${appointment.phone.replace(/\D/g, '').length === 10 ? '57' : ''}${appointment.phone.replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Escribir por WhatsApp a ${appointment.client || appointment.client_name}`}
                      className={`${secondaryButton} inline-flex items-center gap-1.5`}
                    >
                      <MessageCircle size={16} aria-hidden="true" /> WhatsApp
                    </a>
                  )}
                  {live && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => onComplete(appointment)}
                      className={primaryButton}
                    >
                      Terminar y cobrar
                    </button>
                  )}
                </div>
              )}
              {picking === appointment.id && (
                <div className="mt-3 rounded-2xl bg-[#f7f2ea] p-3">
                  <p className="mb-2 text-sm font-bold text-[#5a534a]">
                    Elige la hora que sí puedes. Al cliente le llega el aviso para aceptarla.
                  </p>
                  <SlotPicker
                    loadAvailability={loadAvailability}
                    staffId={appointment.staffId}
                    serviceType={appointment.type}
                    durationMinutes={appointment.duration_minutes || 60}
                    initialDate={appointment.date}
                    onPick={async (slot) => {
                      const note = window.prompt('Nota para el cliente (opcional)', '')
                      if (note === null) return
                      await onPropose(appointment, slot, note)
                      setPicking('')
                    }}
                  />
                </div>
              )}
              {error && (
                <p role="alert" className="mt-2 rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">
                  {error}
                </p>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}
