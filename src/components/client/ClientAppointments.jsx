import { useCallback, useEffect, useState } from 'react'
import {
  acceptAppointmentProposal,
  listMyAppointments,
  proposeAppointmentTime,
  requestAppointmentCancellation,
} from '../../services/loyaltyService'
import { BUSINESS_TIME_ZONE } from '../../utils/businessTime'
import SlotPicker from '../appointments/SlotPicker'

const formatWhen = (iso) =>
  new Intl.DateTimeFormat('es-CO', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: BUSINESS_TIME_ZONE,
  }).format(new Date(iso))

// "Mis citas": ver las próximas citas, pedir la cancelación y responder a un cambio de hora.
export default function ClientAppointments({ customer, refreshKey = 0, loadAvailability }) {
  const [items, setItems] = useState([])
  const [busy, setBusy] = useState('')
  const [picking, setPicking] = useState('')
  const [message, setMessage] = useState('')

  const load = useCallback(async () => {
    if (!customer?.id) return
    try {
      setItems(await listMyAppointments(customer.id))
    } catch (error) {
      setMessage(error.message)
    }
  }, [customer?.id])

  useEffect(() => {
    load()
    const timer = window.setInterval(() => document.visibilityState === 'visible' && load(), 30000)
    window.addEventListener('hairstyle:aviso', load)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('hairstyle:aviso', load)
    }
  }, [load, refreshKey])

  const run = async (id, action, done) => {
    setBusy(id)
    setMessage('')
    try {
      const result = await action()
      setMessage(typeof done === 'function' ? done(result) : done)
      setPicking('')
      await load()
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy('')
    }
  }

  if (!items.length && !message) return null
  return (
    <section className="rounded-3xl border border-[#c9a15c]/25 bg-white p-5 text-left">
      <h2 className="font-sans text-lg font-extrabold">Mis citas</h2>
      <p className="mt-1 text-sm text-[#5a534a]">
        Si no puedes venir, cancela con 3 horas o más de anticipación. Así tus próximas citas se confirman solas.
      </p>
      {message && (
        <p role="status" className="mt-2 rounded-xl bg-[#f7f2ea] p-3 text-sm font-bold text-[#8b5e3c]">
          {message}
        </p>
      )}
      <ul className="mt-3 space-y-3">
        {items.map((appointment) => {
          const proposal = appointment.request_state === 'cambio'
          const salonProposed = proposal && appointment.proposed_by === 'salon'
          const cancelPending = appointment.request_state === 'cancelacion'
          const canCancel =
            ['Pendiente', 'Confirmada'].includes(appointment.status) && !cancelPending && !(proposal && !salonProposed)
          const name = appointment.staff?.name || 'Cualquier profesional'
          return (
            <li
              key={appointment.id}
              className={`rounded-2xl p-4 ${salonProposed ? 'bg-[#121212] text-[#f7f2ea]' : 'bg-[#f7f2ea]'}`}
            >
              <p className="font-extrabold">{formatWhen(appointment.appointment_date)}</p>
              <p className={`text-sm ${salonProposed ? 'text-[#b9ae9c]' : 'text-[#5a534a]'}`}>
                {appointment.service_type} · {name} ·{' '}
                {cancelPending
                  ? 'cancelación pedida, esperando al salón'
                  : appointment.status === 'Pendiente'
                    ? 'por confirmar'
                    : appointment.status.toLowerCase()}
              </p>
              {appointment.status === 'Pendiente' && !cancelPending && !proposal && (
                <p className="mt-2 rounded-xl bg-white p-3 text-[15px] leading-snug text-[#3f3a33]">
                  El salón confirmará tu cita pronto. Te avisamos aquí apenas quede lista.
                </p>
              )}

              {salonProposed && (
                <div className="mt-3 space-y-3">
                  <p className="rounded-xl bg-[#e4c88a]/15 p-3 text-sm font-bold text-[#e4c88a]">
                    {name} propone cambiarla para el{' '}
                    <span className="whitespace-nowrap">{formatWhen(appointment.proposed_date)}</span>.
                    {appointment.proposal_note ? ` "${appointment.proposal_note}"` : ''}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <button
                      type="button"
                      disabled={busy === appointment.id}
                      onClick={() =>
                        run(
                          appointment.id,
                          () => acceptAppointmentProposal(appointment.id),
                          'Listo: tu cita quedó en la nueva hora.',
                        )
                      }
                      className="min-h-12 rounded-xl bg-[#e4c88a] font-extrabold text-[#121212] disabled:opacity-50"
                    >
                      Aceptar
                    </button>
                    {loadAvailability && (
                      <button
                        type="button"
                        onClick={() => setPicking(picking === appointment.id ? '' : appointment.id)}
                        className="min-h-12 rounded-xl border border-[#f7f2ea]/25 font-extrabold"
                      >
                        Elegir otra hora
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy === appointment.id}
                      onClick={() =>
                        window.confirm('¿Cancelar la cita?') &&
                        run(
                          appointment.id,
                          () => requestAppointmentCancellation(appointment.id, 'No le sirve el cambio'),
                          'Cita cancelada.',
                        )
                      }
                      className="min-h-12 rounded-xl font-extrabold text-[#f3b9ad] disabled:opacity-50"
                    >
                      Cancelar cita
                    </button>
                  </div>
                  {picking === appointment.id && (
                    <SlotPicker
                      dark
                      loadAvailability={loadAvailability}
                      staffId={appointment.staff_id}
                      serviceType={appointment.service_type}
                      durationMinutes={appointment.duration_minutes || 60}
                      initialDate={appointment.proposed_date}
                      onPick={(slot) =>
                        run(
                          appointment.id,
                          () => proposeAppointmentTime(appointment.id, slot, null),
                          'Enviamos tu propuesta al salón. Te avisamos cuando responda.',
                        )
                      }
                    />
                  )}
                </div>
              )}

              {proposal && !salonProposed && (
                <p className="mt-2 text-sm font-bold text-[#8b5e3c]">
                  Propusiste {formatWhen(appointment.proposed_date)}. Esperando respuesta del salón.
                </p>
              )}

              {canCancel && !salonProposed && (
                <button
                  type="button"
                  disabled={busy === appointment.id}
                  onClick={() => {
                    const reason = window.prompt(
                      'Vas a cancelar esta cita y la hora quedará libre para otra persona. ¿Por qué cancelas? (opcional)',
                      '',
                    )
                    if (reason === null) return
                    run(
                      appointment.id,
                      () => requestAppointmentCancellation(appointment.id, reason),
                      (result) =>
                        result?.status === 'Cancelada'
                          ? 'Listo, cancelamos tu cita y la hora quedó libre. Gracias por avisar.'
                          : 'Pedimos la cancelación. El salón te confirmará.',
                    )
                  }}
                  className="mt-3 min-h-11 rounded-xl border border-red-200 px-4 text-sm font-extrabold text-red-700 disabled:opacity-50"
                >
                  {busy === appointment.id ? 'Cancelando…' : 'Cancelar cita'}
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
