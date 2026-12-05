import { CalendarDays, HelpCircle, Plus, ScanLine } from 'lucide-react'
import { BUSINESS_TIME_ZONE, getBusinessDateKey } from '../../utils/businessTime'

const money = (value) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(value || 0)
const timeOf = (value) =>
  new Date(value).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: BUSINESS_TIME_ZONE })
const todayLabel = () =>
  new Intl.DateTimeFormat('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: BUSINESS_TIME_ZONE,
  }).format(new Date())

const OPEN = ['Pendiente', 'Confirmada', 'En espera', 'En atención']

// Inicio del salón en el orden que pidió la dueña: agenda, atendidos y lo ganado.
export default function AdminToday({
  appointments = [],
  cash,
  staff = [],
  arrivals,
  onGoAgenda,
  onRegister,
  onScanCard,
  myName = '',
  isManager = true,
  onGuide,
}) {
  const todayKey = getBusinessDateKey()
  const today = appointments
    .filter(
      (item) =>
        OPEN.includes(item.status) && getBusinessDateKey(new Date(item.date || item.appointment_date)) === todayKey,
    )
    .sort((a, b) => new Date(a.date || a.appointment_date) - new Date(b.date || b.appointment_date))
  const pending = appointments.filter((item) => item.status === 'Pendiente').length
  const mine = staff.find((member) => member.name === myName)
  const served = isManager ? cash?.services?.length || 0 : mine?.count || 0
  const team = isManager ? staff : staff.filter((member) => member.name === myName)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-sm font-bold text-[#5a534a]">
            <span className="first-letter:uppercase">{todayLabel()}</span>
            {onGuide && (
              <button
                type="button"
                onClick={onGuide}
                className="flex min-h-9 items-center gap-1 rounded-full border border-[#cbbfa9] px-2.5 text-xs font-bold text-[#8b5e3c]"
              >
                <HelpCircle size={14} aria-hidden="true" /> ¿Cómo se usa?
              </button>
            )}
          </p>
          <h1 className="font-serif text-[32px] font-bold italic leading-tight lg:text-[40px]">
            {myName ? `Hola, ${myName}` : 'Hoy en el salón'}
          </h1>
        </div>
        <div className="grid w-full grid-cols-[1fr_auto] gap-2 sm:w-auto">
          {onScanCard && (
            <button
              type="button"
              data-guide="scan-card"
              onClick={onScanCard}
              className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-[#121212] px-5 text-base font-extrabold text-[#e4c88a]"
            >
              <ScanLine size={20} aria-hidden="true" /> Escanear tarjeta
            </button>
          )}
          <button
            type="button"
            data-guide="register"
            onClick={onRegister}
            className="flex h-14 items-center justify-center gap-1.5 rounded-2xl border border-[#cbbfa9] bg-white px-4 text-sm font-extrabold"
          >
            <Plus size={18} aria-hidden="true" /> Registrar
          </button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[3fr_2fr] lg:items-start">
        <div data-guide="arrivals" className="space-y-5 lg:order-2">
          {arrivals}
        </div>

        <div className="space-y-5 lg:order-1">
          <section data-guide="agenda" aria-labelledby="hoy-agenda">
            <div className="flex items-baseline justify-between">
              <h2 id="hoy-agenda" className="font-sans text-[17px] font-extrabold">
                Agenda
              </h2>
              <button type="button" onClick={onGoAgenda} className="min-h-11 text-sm font-bold text-[#8b5e3c]">
                {today.length} hoy{pending ? ` · ${pending} por confirmar` : ''} ›
              </button>
            </div>
            {!today.length ? (
              <button
                type="button"
                onClick={onGoAgenda}
                className="mt-1 flex w-full items-center gap-3 rounded-2xl border border-dashed border-[#cbbfa9] p-4 text-left text-sm font-bold text-[#5a534a]"
              >
                <CalendarDays size={20} aria-hidden="true" /> Sin citas para hoy. Los que llegan sin cita aparecen en
                Llegadas.
              </button>
            ) : (
              <ul className="mt-1 space-y-2">
                {today.slice(0, 6).map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={onGoAgenda}
                      className={`flex w-full items-center gap-3 rounded-2xl bg-white p-3.5 text-left ${
                        item.status === 'Pendiente' ? 'border-[1.5px] border-[#c9a15c]' : 'border border-[#e2d8c8]'
                      }`}
                    >
                      <span className="w-[5.5rem] shrink-0 whitespace-nowrap text-[15px] font-extrabold">
                        {timeOf(item.date || item.appointment_date)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold">
                          {item.client || item.client_name} · {item.type || item.service_type}
                        </span>
                        <span
                          className={`block text-xs ${item.status === 'Pendiente' ? 'font-bold text-[#8b5e3c]' : 'text-[#5a534a]'}`}
                        >
                          {item.staffName || 'Cualquier profesional'} ·{' '}
                          {item.status === 'Pendiente' ? 'por confirmar' : item.status.toLowerCase()}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section data-guide="summary" className="grid grid-cols-2 gap-3" aria-label="Resumen de hoy">
            <div className="rounded-[20px] border border-[#e2d8c8] bg-white p-4">
              <p className="text-[13px] font-bold text-[#5a534a]">Atendidos</p>
              <p className="mt-1 text-[34px] font-extrabold leading-none">{served}</p>
            </div>
            <div className="rounded-[20px] bg-[#121212] p-4 text-[#f7f2ea]">
              <p className="text-[13px] font-bold text-[#b9ae9c]">{isManager ? 'Ganado hoy' : 'Lo tuyo hoy'}</p>
              <p className="mt-1 text-[26px] font-extrabold leading-tight text-[#e4c88a]">
                {money(isManager ? cash?.total : mine?.commission)}
              </p>
              <p className="mt-1 text-xs text-[#b9ae9c]">
                {isManager
                  ? `Efectivo ${money(cash?.cash)} · Nequi ${money(cash?.nequi)}`
                  : `Tu parte de ${mine?.count || 0} servicio${mine?.count === 1 ? '' : 's'}`}
              </p>
            </div>
          </section>

          {team.length > 0 && (
            <section
              data-guide="team"
              aria-labelledby="hoy-cada-uno"
              className="rounded-[20px] border border-[#e2d8c8] bg-white p-4"
            >
              <h2 id="hoy-cada-uno" className="font-sans text-[15px] font-extrabold">
                {isManager ? 'Lo de cada uno hoy' : 'Tu nómina de hoy'}
              </h2>
              <ul className="mt-2 divide-y divide-[#efe6d8]">
                {team.map((member) => (
                  <li
                    key={member.name}
                    className={`flex items-center gap-3 py-2.5 ${member.name === myName ? '-mx-2 rounded-xl bg-[#f3ede3] px-2' : ''}`}
                  >
                    <span className="flex-1">
                      <span className="block font-bold">
                        {member.name}
                        {member.name === myName ? ' (tú)' : ''}
                      </span>
                      <span className="block text-xs text-[#5a534a]">
                        {member.count} servicio{member.count === 1 ? '' : 's'}
                        {member.isOwner
                          ? ' · dueña, recibe comisiones'
                          : ` · recibe el ${Math.round(member.percentage * 100)}%`}
                      </span>
                    </span>
                    <span className="font-extrabold">{money(member.commission)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
