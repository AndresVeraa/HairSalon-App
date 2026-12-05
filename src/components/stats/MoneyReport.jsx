import { useMemo, useState } from 'react'
import { Download, FileSpreadsheet, Printer } from 'lucide-react'
import { addBusinessDays, getBusinessDateKey, getBusinessMonthStart } from '../../utils/businessTime'

const money = (value) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(value || 0)
const amount = (service) => Math.round(Number.parseFloat(service.price || 0))

// Plata: periodo rápido (hoy, semana, mes o fechas), total con efectivo/Nequi,
// lo de cada persona, ventas por día y descargas.
export default function MoneyReport({
  services: allServices = [],
  income: allIncome = 0,
  dailyData: allDaily = [],
  maxDaily: allMax = 1,
  myName = '',
  isOwner = true,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  onCsv,
  onExcel,
  onPdf,
  staff = [],
}) {
  // Quien no es dueña ve primero lo suyo; puede cambiar a todo el salón.
  const [onlyMine, setOnlyMine] = useState(Boolean(myName) && !isOwner)
  const services = useMemo(
    () => (onlyMine && myName ? allServices.filter((item) => item.staff === myName) : allServices),
    [allServices, onlyMine, myName],
  )
  const income = onlyMine ? services.reduce((sum, item) => sum + amount(item), 0) : allIncome
  const dailyData = useMemo(() => {
    if (!onlyMine) return allDaily
    return allDaily.map((day) => ({
      ...day,
      total: services
        .filter((item) => getBusinessDateKey(item.date) === day.day)
        .reduce((sum, item) => sum + amount(item), 0),
    }))
  }, [allDaily, onlyMine, services])
  const maxDaily = onlyMine ? Math.max(1, ...dailyData.map((day) => day.total)) : allMax
  const today = getBusinessDateKey()
  const presets = [
    ['hoy', 'Hoy', today, today],
    ['semana', '7 días', addBusinessDays(today, -6), today],
    ['mes', 'Este mes', getBusinessMonthStart(), today],
  ]
  const activePreset = presets.find(([, , start, end]) => start === startDate && end === endDate)?.[0] || 'fechas'
  const valid = startDate <= endDate

  const split = useMemo(
    () =>
      services.reduce(
        (totals, service) => {
          if (service.paymentMethod === 'Nequi') totals.nequi += amount(service)
          else totals.cash += amount(service)
          return totals
        },
        { cash: 0, nequi: 0 },
      ),
    [services],
  )

  const byPerson = useMemo(() => {
    const map = new Map()
    services.forEach((service) => {
      const name = service.staff || 'Sin asignar'
      const row = map.get(name) || { name, total: 0, count: 0 }
      row.total += amount(service)
      row.count += 1
      map.set(name, row)
    })
    return [...map.values()]
      .map((row) => ({ ...row, member: staff.find((item) => item.name === row.name) }))
      .sort((a, b) => b.total - a.total)
  }, [services, staff])

  const chip = (on) =>
    `min-h-11 rounded-full px-2 text-sm font-extrabold ${on ? 'bg-[#121212] text-[#e4c88a]' : 'text-[#5a534a]'}`

  return (
    <div className="space-y-4 text-left">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-[32px] font-bold italic leading-tight">{onlyMine ? 'Mi plata' : 'Plata'}</h2>
        {myName && isOwner && (
          <div className="grid grid-cols-2 gap-1 rounded-full bg-[#121212] p-1" role="group" aria-label="Ver">
            <button
              type="button"
              aria-pressed={onlyMine}
              onClick={() => setOnlyMine(true)}
              className={`min-h-10 rounded-full px-3 text-sm font-extrabold ${onlyMine ? 'bg-[#e4c88a] text-[#121212]' : 'text-[#b9ae9c]'}`}
            >
              Lo mío
            </button>
            <button
              type="button"
              aria-pressed={!onlyMine}
              onClick={() => setOnlyMine(false)}
              className={`min-h-10 rounded-full px-3 text-sm font-extrabold ${!onlyMine ? 'bg-[#e4c88a] text-[#121212]' : 'text-[#b9ae9c]'}`}
            >
              Todo el salón
            </button>
          </div>
        )}
      </div>

      <div
        className="grid grid-cols-4 gap-1 rounded-full border border-[#e2d8c8] bg-white p-1"
        role="group"
        aria-label="Periodo"
      >
        {presets.map(([id, label, start, end]) => (
          <button
            type="button"
            key={id}
            aria-pressed={activePreset === id}
            onClick={() => {
              onStartDateChange(start)
              onEndDateChange(end)
            }}
            className={chip(activePreset === id)}
          >
            {label}
          </button>
        ))}
        <span className={`${chip(activePreset === 'fechas')} grid place-items-center`}>Fechas</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs font-bold text-[#5a534a]">
          Desde
          <input
            type="date"
            value={startDate}
            onChange={(event) => onStartDateChange(event.target.value)}
            className="mt-1 h-11 w-full min-w-0 rounded-xl border border-[#e2d8c8] bg-white px-2 text-sm font-bold text-[#121212]"
          />
        </label>
        <label className="text-xs font-bold text-[#5a534a]">
          Hasta
          <input
            type="date"
            value={endDate}
            onChange={(event) => onEndDateChange(event.target.value)}
            className="mt-1 h-11 w-full min-w-0 rounded-xl border border-[#e2d8c8] bg-white px-2 text-sm font-bold text-[#121212]"
          />
        </label>
      </div>

      {!valid ? (
        <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm font-bold text-red-700">
          La fecha inicial debe ser anterior o igual a la final.
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <section className="rounded-[24px] bg-[#121212] p-5 text-[#f7f2ea]" aria-label="Total del periodo">
            <p className="text-sm text-[#b9ae9c]">Total del periodo</p>
            <p className="mt-1 text-[34px] font-extrabold leading-tight text-[#e4c88a]">{money(income)}</p>
            <p className="mt-1 text-sm text-[#b9ae9c]">
              Efectivo {money(split.cash)} · Nequi {money(split.nequi)} · {services.length} servicio
              {services.length === 1 ? '' : 's'}
            </p>
            {dailyData.length > 0 && (
              <div
                className="mt-4 flex h-28 items-end gap-1 overflow-x-auto"
                role="img"
                aria-label="Ventas por día del periodo"
              >
                {dailyData.map((item) => (
                  <div
                    key={item.day}
                    className="flex h-full min-w-[18px] flex-1 flex-col items-center justify-end gap-1"
                  >
                    <div
                      style={{ height: `${Math.max((item.total / (maxDaily || 1)) * 100, item.total ? 4 : 2)}%` }}
                      className={`w-full max-w-[16px] rounded-t-md ${item.total ? 'bg-[#e4c88a]' : 'bg-[#2d2a25]'}`}
                      title={`${item.day}: ${money(item.total)}`}
                    />
                    <span className="text-[9px] text-[#b9ae9c]">{item.day.slice(-2)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="space-y-4">
            <section aria-labelledby="plata-personas">
              <h3 id="plata-personas" className="font-sans text-base font-extrabold">
                Por persona
              </h3>
              {!byPerson.length && <p className="mt-2 text-sm text-[#5a534a]">Sin servicios en este periodo.</p>}
              <ul className="mt-2 space-y-2">
                {byPerson.map((row) => (
                  <li
                    key={row.name}
                    className="flex items-center gap-3 rounded-2xl border border-[#e2d8c8] bg-white px-3.5 py-3"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-extrabold">{row.name}</span>
                      <span className="block text-xs text-[#5a534a]">
                        {row.count} servicio{row.count === 1 ? '' : 's'}
                        {row.member && !row.member.isOwner && row.member.percentage < 1
                          ? ` · recibe ${money(Math.round(row.total * row.member.percentage))} (${Math.round(row.member.percentage * 100)}%)`
                          : ''}
                      </span>
                    </span>
                    <span className="shrink-0 font-extrabold">{money(row.total)}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section aria-labelledby="plata-descargas">
              <h3 id="plata-descargas" className="font-sans text-base font-extrabold">
                Descargar
              </h3>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={onExcel}
                  className="flex min-h-12 items-center justify-center gap-1.5 rounded-2xl border border-[#cbbfa9] bg-white text-sm font-extrabold"
                >
                  <FileSpreadsheet size={16} aria-hidden="true" /> Excel
                </button>
                <button
                  type="button"
                  onClick={onCsv}
                  className="flex min-h-12 items-center justify-center gap-1.5 rounded-2xl border border-[#cbbfa9] bg-white text-sm font-extrabold"
                >
                  <Download size={16} aria-hidden="true" /> CSV
                </button>
                <button
                  type="button"
                  onClick={onPdf}
                  className="flex min-h-12 items-center justify-center gap-1.5 rounded-2xl bg-[#121212] text-sm font-extrabold text-[#e4c88a]"
                >
                  <Printer size={16} aria-hidden="true" /> PDF
                </button>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  )
}
