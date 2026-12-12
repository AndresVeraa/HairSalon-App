import { useState } from 'react'
import { CalendarDays } from 'lucide-react'
import ReputationChip from '../appointments/ReputationChip'
import { arrivedOnTime, canCheckIn, checkInFrom, clientDetailsText } from '../../utils/reputation'
import { BUSINESS_TIME_ZONE, getBusinessDateKey } from '../../utils/businessTime'

const timeOf = (value) =>
  new Date(value).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: BUSINESS_TIME_ZONE })
const whenOf = (item) => item.date || item.appointment_date
const dayOf = (value) =>
  new Date(value).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', timeZone: BUSINESS_TIME_ZONE })
const shortDay = (value) =>
  new Date(value).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', timeZone: BUSINESS_TIME_ZONE })
const nameOf = (item) => (item.client || item.client_name || 'El cliente').split(' ')[0]

const big = 'min-h-12 flex-1 rounded-xl px-3 text-[15px] font-extrabold disabled:opacity-50'
const dark = `${big} bg-[#121212] text-[#f7f2ea]`
const light = `${big} border-2 border-[#121212]/20 bg-white text-[#121212]`

// Qué significa cada estado, en palabras del salón.
function hint(item) {
  if (item.status === 'Pendiente') return 'Confírmala o recházala. Al cliente le llega el aviso.'
  if (item.status === 'Confirmada') {
    const past = new Date(whenOf(item)) < new Date()
    if (!canCheckIn(item))
      return `Podrás tocar «Llegó» desde las ${timeOf(checkInFrom(item))} (una hora antes de la cita).`
    return past
      ? 'Ya pasó la hora. Toca «Llegó» si está aquí o «No vino» si no llegó.'
      : 'Cuando llegue, toca «Llegó»: así anotamos su hora de llegada.'
  }
  if (item.status === 'En espera') {
    if (!item.checked_in_at) return 'Está esperando. Toca «Empezar» cuando lo atiendas.'
    return `Llegó a las ${timeOf(item.checked_in_at)} · ${arrivedOnTime(item) ? 'a tiempo' : 'tarde'}. Toca «Empezar» cuando lo atiendas.`
  }
  if (item.status === 'En atención')
    return `Lo están atendiendo${item.started_at ? ` (empezó a las ${timeOf(item.started_at)})` : ''}. Al terminar, toca «Terminar y cobrar».`
  return ''
}

// Control de asistencia de hoy: cada cita con los botones del paso que sigue.
export default function TodayAttendance({
  today,
  allToday,
  pending,
  reputations = {},
  loadingId,
  onGoAgenda,
  onConfirm,
  onReject,
  onArrived,
  onNoShow,
  onStart,
  onComplete,
  onClose,
}) {
  const [notice, setNotice] = useState('')
  const act = async (item, fn, message) => {
    if (!fn) return
    setNotice('')
    try {
      const updated = await fn(item)
      setNotice(typeof message === 'function' ? message(updated || item) : message)
    } catch (error) {
      setNotice(error?.message || 'No se pudo guardar. Intenta de nuevo.')
    }
  }

  const arrivedOk = allToday.filter((item) => item.checked_in_at && arrivedOnTime(item)).length
  const arrivedLate = allToday.filter((item) => item.checked_in_at && !arrivedOnTime(item)).length
  const noShow = allToday.filter((item) => item.status === 'No asistió').length

  return (
    <section aria-labelledby="hoy-agenda" data-guide="agenda" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 id="hoy-agenda" className="font-sans text-[15px] font-extrabold">
          Citas y asistencia de hoy
        </h2>
        <button type="button" onClick={onGoAgenda} className="min-h-11 text-sm font-bold text-[#8b5e3c]">
          {today.filter((item) => getBusinessDateKey(new Date(whenOf(item))) === getBusinessDateKey()).length} hoy
          {pending ? ` · ${pending} por confirmar` : ''} ›
        </button>
      </div>
      {(arrivedOk > 0 || arrivedLate > 0 || noShow > 0) && (
        <p className="rounded-2xl bg-white px-4 py-2.5 text-sm font-bold text-[#3f3a33]">
          Asistencia: ✅ {arrivedOk} a tiempo · 🕐 {arrivedLate} tarde · ❌ {noShow} no{' '}
          {noShow === 1 ? 'vino' : 'vinieron'}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-2xl bg-[#eef3e6] px-4 py-3 text-[15px] font-bold text-[#3d5a1e]">
          {notice}
        </p>
      )}
      {!today.length ? (
        <button
          type="button"
          onClick={onGoAgenda}
          className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-[#cbbfa9] p-4 text-left text-sm font-bold text-[#5a534a]"
        >
          <CalendarDays size={20} aria-hidden="true" /> Sin citas para hoy. Los que llegan sin cita aparecen en
          Llegadas.
        </button>
      ) : (
        <ul className="space-y-2">
          {today.map((item) => {
            const loading = loadingId === item.id
            const past = new Date(whenOf(item)) < new Date()
            const name = nameOf(item)
            const old = getBusinessDateKey(new Date(whenOf(item))) < getBusinessDateKey()
            return (
              <li
                key={item.id}
                className={`rounded-2xl bg-white p-3.5 ${item.status === 'Pendiente' ? 'border-[1.5px] border-[#c9a15c]' : 'border border-[#e2d8c8]'}`}
              >
                <div className="flex items-start gap-3">
                  <span className="w-[5.2rem] shrink-0 whitespace-nowrap text-[15px] font-extrabold">
                    {timeOf(whenOf(item))}
                    {old && (
                      <span className="block text-xs font-bold capitalize text-[#8a2a1b]">
                        {shortDay(whenOf(item))}
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold">{item.client || item.client_name}</span>
                      <ReputationChip reputation={reputations[item.customer_id]} detailed />
                    </span>
                    <span className="block text-xs text-[#5a534a]">
                      {item.type || item.service_type} · {item.staffName || 'Cualquier profesional'}
                      {item.auto_confirmed ? ' · se confirmó sola' : ''}
                    </span>
                    {clientDetailsText(item) && (
                      <span className="mt-1 block rounded-lg bg-white px-2 py-1 text-[13px] font-bold text-[#3f3a33]">
                        {clientDetailsText(item)}
                      </span>
                    )}
                    {old && (
                      <span className="mt-1 block rounded-lg bg-[#fbeae6] px-2 py-1 text-[13px] font-bold text-[#8a2a1b]">
                        Quedó abierta del {dayOf(whenOf(item))}. Ciérrala con uno de estos botones.
                      </span>
                    )}
                    {!old && <span className="mt-1 block text-[13px] text-[#3f3a33]">{hint(item)}</span>}
                  </span>
                </div>
                <div className="mt-2.5 flex gap-2">
                  {old ? (
                    <>
                      {item.status === 'Confirmada' ? (
                        <button
                          type="button"
                          disabled={loading}
                          className={dark}
                          onClick={() =>
                            window.confirm(`¿Confirmas que ${name} no vino? Esto queda en su historial.`) &&
                            act(item, (x) => onClose?.(x, 'no_vino'), `Listo: anotamos que ${name} no vino.`)
                          }
                        >
                          No vino
                        </button>
                      ) : (
                        <button type="button" disabled={loading} className={dark} onClick={() => onComplete?.(item)}>
                          Sí se atendió: cobrar
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={loading}
                        className={light}
                        onClick={() =>
                          window.confirm(
                            `¿Cerrar la cita de ${name} sin cobrar? Úsalo si fue una prueba o un error. No afecta al cliente.`,
                          ) && act(item, (x) => onClose?.(x, 'sin_cobrar'), `Listo: la cita de ${name} quedó cerrada.`)
                        }
                      >
                        Cerrar sin cobrar
                      </button>
                    </>
                  ) : (
                    <>
                      {item.status === 'Pendiente' && (
                        <>
                          <button
                            type="button"
                            disabled={loading}
                            className={dark}
                            onClick={() =>
                              act(
                                item,
                                onConfirm,
                                `Confirmada. A ${name} le llegó el aviso de que su cita quedó lista.`,
                              )
                            }
                          >
                            ✓ Confirmar
                          </button>
                          <button
                            type="button"
                            disabled={loading}
                            className={light}
                            onClick={() =>
                              window.confirm(
                                `¿Rechazar la cita de ${name}? Le llegará un aviso para pedir otra hora.`,
                              ) && act(item, (x) => onReject?.(x.id), `Rechazada. A ${name} le llegó el aviso.`)
                            }
                          >
                            Rechazar
                          </button>
                        </>
                      )}
                      {item.status === 'Confirmada' && (
                        <>
                          {canCheckIn(item) && (
                            <button
                              type="button"
                              disabled={loading}
                              className={dark}
                              onClick={() =>
                                act(item, onArrived, (updated) => {
                                  const at = updated.checked_in_at || new Date().toISOString()
                                  const ok = arrivedOnTime({ ...item, checked_in_at: at })
                                  return `Anotamos que ${name} llegó a las ${timeOf(at)} (${ok ? 'a tiempo' : 'tarde'}). Esto cuenta para su reputación.`
                                })
                              }
                            >
                              Llegó
                            </button>
                          )}
                          {past && (
                            <button
                              type="button"
                              disabled={loading}
                              className={light}
                              onClick={() =>
                                window.confirm(`¿Confirmas que ${name} no vino? Esto queda en su historial.`) &&
                                act(
                                  item,
                                  onNoShow,
                                  `Anotamos que ${name} no vino. Su próxima cita la tendrá que confirmar alguien del salón.`,
                                )
                              }
                            >
                              No vino
                            </button>
                          )}
                          {!past && (
                            <button
                              type="button"
                              disabled={loading}
                              className={light}
                              onClick={() =>
                                window.confirm(
                                  `¿Cancelar la cita de ${name}? Úsalo si el cliente avisó o pidió otro servicio. No afecta su reputación.`,
                                ) &&
                                act(
                                  item,
                                  (x) => onClose?.(x, 'sin_cobrar'),
                                  `Listo: la cita de ${name} quedó cancelada.`,
                                )
                              }
                            >
                              Cancelar
                            </button>
                          )}
                        </>
                      )}
                      {item.status === 'En espera' && (
                        <button
                          type="button"
                          disabled={loading}
                          className={dark}
                          onClick={() =>
                            act(item, onStart, `Empezaste a atender a ${name}. Al terminar, toca «Cobrar».`)
                          }
                        >
                          Empezar
                        </button>
                      )}
                      {item.status === 'En atención' && (
                        <button type="button" disabled={loading} className={dark} onClick={() => onComplete?.(item)}>
                          Terminar y cobrar
                        </button>
                      )}
                    </>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
