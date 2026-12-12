import { getBusinessDateKey } from './businessTime'
// Reputación del cliente (ver customer_reputation en 20261206150000_reputation_auto_confirm.sql).
export const ON_TIME_MINUTES = 20

export function reputationText(reputation) {
  if (!reputation) return null
  if (reputation.level === 'cumplido') return { tone: 'good', label: 'Cumplido', detail: 'Siempre llega a tiempo' }
  if (reputation.level === 'incumplido') {
    const parts = []
    if (reputation.no_show) parts.push(`faltó ${reputation.no_show} ${reputation.no_show === 1 ? 'vez' : 'veces'}`)
    if (reputation.late) parts.push(`llegó tarde ${reputation.late} ${reputation.late === 1 ? 'vez' : 'veces'}`)
    if (reputation.late_cancel)
      parts.push(`canceló tarde ${reputation.late_cancel} ${reputation.late_cancel === 1 ? 'vez' : 'veces'}`)
    return { tone: 'bad', label: 'Ojo', detail: parts.join(' · ') || 'ha incumplido' }
  }
  if (reputation.late || reputation.late_cancel)
    return { tone: 'mid', label: 'En observación', detail: 'tuvo un fallo hace poco' }
  return { tone: 'mid', label: 'Nuevo', detail: 'todavía no tiene historial' }
}

// Llegó a tiempo si la llegada fue hasta 20 min después de la hora de la cita.
export const arrivedOnTime = (appointment) =>
  !appointment?.checked_in_at ||
  new Date(appointment.checked_in_at) - new Date(appointment.date || appointment.appointment_date) <=
    ON_TIME_MINUTES * 60000

// «Llegó» y «Empezar» se habilitan desde 1 hora antes de la cita (igual que en la base de datos).
export const EARLY_CHECKIN_MINUTES = 60
const whenOf = (appointment) => new Date(appointment?.date || appointment?.appointment_date)
export const checkInFrom = (appointment) => new Date(whenOf(appointment).getTime() - EARLY_CHECKIN_MINUTES * 60000)
// Una cita de un día anterior ya no admite «Llegó»: se cierra con «No vino» o «Cerrar sin cobrar».
export const isPastDay = (appointment) => getBusinessDateKey(whenOf(appointment)) < getBusinessDateKey()
export const canCheckIn = (appointment, now = new Date()) => !isPastDay(appointment) && checkInFrom(appointment) <= now

// Detalles que el cliente dejó al pedir la cita (cabello y nota), en una línea.
const HAIR_TEXT = { corto: 'cabello corto', medio: 'cabello a los hombros', largo: 'cabello largo' }
export const clientDetailsText = (appointment) =>
  [HAIR_TEXT[appointment?.hair_length], appointment?.client_note ? `«${appointment.client_note}»` : '']
    .filter(Boolean)
    .join(' · ')
