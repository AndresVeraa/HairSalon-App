import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowLeft, MessageCircle, Plus, Search } from 'lucide-react'
import { isSupabaseConfigured } from '../../lib/supabaseClient'
import { listCardAlerts } from '../../services/loyaltyService'
import { phoneTail, repeatedNames } from '../../utils/customerLabel'
import CustomerForm from './CustomerForm'
import CustomerCardIssuer from './CustomerCardIssuer'
import PointAdjustmentForm from './PointAdjustmentForm'

const FILTERS = [
  ['todos', 'Todos'],
  ['mitad', 'Le toca 50%'],
  ['premio', 'Puede canjear'],
  ['nuevos', 'Nuevos'],
]

const normalize = (value) => (value || '').toString().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

const whatsappLink = (phone) => {
  const digits = (phone || '').replace(/\D/g, '')
  if (!digits) return ''
  return `https://wa.me/${digits.length === 10 ? `57${digits}` : digits}`
}

function StampDots({ count, size = 'sm' }) {
  const box = size === 'sm' ? 'h-2.5 w-2.5' : 'h-6 w-6'
  return (
    <span className="flex gap-1" aria-label={`${count} de 4 sellos`}>
      {[0, 1, 2, 3].map((index) => (
        <span
          key={index}
          className={`${box} rounded-full ${index < count ? 'bg-[#c9a15c]' : size === 'sm' ? 'bg-[#e2d8c8]' : 'border-[1.5px] border-dashed border-[#e4c88a]/50'}`}
        />
      ))}
    </span>
  )
}

// Clientes: buscar, filtrar y abrir la ficha con lo que el salón necesita en el momento.
// Celular: lista y ficha en pantallas separadas. Computador: lista a la izquierda y ficha a la derecha.
export default function LoyaltyPanel({
  customers,
  onCreate,
  onSelect,
  selectedCustomer,
  onCloseProfile,
  onAdjustPoints,
  adjustmentLoading,
  adjustmentMessage,
  onCustomerUpdated,
  onRegisterService,
  children,
}) {
  const [showForm, setShowForm] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('todos')
  const [tool, setTool] = useState('')

  const counts = useMemo(
    () => ({
      todos: customers.length,
      mitad: customers.filter((item) => item.promotion_used).length,
      premio: customers.filter((item) => (item.total_points || 0) >= 40).length,
      nuevos: customers.filter((item) => !(item.total_cuts > 0)).length,
    }),
    [customers],
  )

  const visible = useMemo(() => {
    const term = normalize(query)
    return customers
      .filter((item) =>
        filter === 'mitad'
          ? item.promotion_used
          : filter === 'premio'
            ? (item.total_points || 0) >= 40
            : filter === 'nuevos'
              ? !(item.total_cuts > 0)
              : true,
      )
      .filter(
        (item) =>
          !term ||
          [item.name, item.alias, item.phone, item.email, item.nfc_qr_token].some((field) =>
            normalize(field).includes(term),
          ),
      )
  }, [customers, query, filter])

  const selected = selectedCustomer
  const isRepeated = useMemo(() => repeatedNames(customers), [customers])
  const [alerts, setAlerts] = useState([])
  const [showAlerts, setShowAlerts] = useState(false)
  useEffect(() => {
    if (!isSupabaseConfigured) return
    listCardAlerts()
      .then(setAlerts)
      .catch(() => setAlerts([]))
  }, [customers.length])
  const open = (customer) => {
    setTool('')
    onSelect(customer)
  }

  return (
    <div className="space-y-4 text-left">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-serif text-[32px] font-bold italic leading-tight">Clientes</h2>
        <button
          type="button"
          onClick={() => setShowForm((value) => !value)}
          className="flex min-h-11 items-center gap-1.5 rounded-2xl bg-[#121212] px-4 text-sm font-extrabold text-[#e4c88a]"
        >
          <Plus size={18} aria-hidden="true" /> Nuevo
        </button>
      </div>

      {alerts.length > 0 && (
        <section className="rounded-2xl border border-[#e0b25b]/50 bg-[#fff6e3] p-3 text-left">
          <button
            type="button"
            aria-expanded={showAlerts}
            onClick={() => setShowAlerts((value) => !value)}
            className="flex min-h-11 w-full items-center gap-2 text-sm font-extrabold text-[#7a5413]"
          >
            <AlertTriangle size={18} aria-hidden="true" />
            {alerts.length === 1 ? '1 tarjeta' : `${alerts.length} tarjetas`} con varios servicios el mismo día
            <span className="ml-auto text-xs font-bold">{showAlerts ? 'Ocultar' : 'Revisar'}</span>
          </button>
          {showAlerts && (
            <ul className="mt-1 space-y-1">
              {alerts.map((alert) => {
                const customer = customers.find((item) => (item.customer_id || item.id) === alert.customer_id)
                return (
                  <li key={`${alert.customer_id}-${alert.day}`}>
                    <button
                      type="button"
                      onClick={() => customer && open(customer)}
                      className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl bg-white px-3 text-left text-sm"
                    >
                      <span className="font-bold">{alert.customer_name}</span>
                      <span className="text-xs text-[#5a534a]">
                        {new Date(`${alert.day}T12:00:00`).toLocaleDateString('es-CO', {
                          day: 'numeric',
                          month: 'short',
                        })}{' '}
                        · {alert.cuts} cortes · {alert.services} servicios
                      </span>
                    </button>
                  </li>
                )
              })}
              <li className="px-1 pt-1 text-xs text-[#7a5413]">
                Solo el primer corte del día suma sello y solo 2 servicios dan puntos, así que no ganan de más. Sirve
                para notar si alguien usa su tarjeta para pagar a otros.
              </li>
            </ul>
          )}
        </section>
      )}

      {showForm && (
        <CustomerForm
          onSave={async (formData) => {
            await onCreate(formData)
            setShowForm(false)
          }}
          onCancel={() => setShowForm(false)}
        />
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
        <section className={`space-y-3 ${selected ? 'hidden lg:block' : ''}`} aria-label="Lista de clientes">
          <label className="relative flex h-12 items-center gap-2 rounded-2xl border border-[#e2d8c8] bg-white px-3">
            <Search size={20} className="shrink-0 text-[#5a534a]" aria-hidden="true" />
            <span className="sr-only">Buscar cliente</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Nombre, celular o tarjeta"
              className="h-full min-w-0 flex-1 bg-transparent text-base outline-none"
            />
          </label>
          <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filtro">
            {FILTERS.map(([id, label]) => (
              <button
                type="button"
                key={id}
                aria-pressed={filter === id}
                onClick={() => setFilter(id)}
                className={`flex min-h-10 shrink-0 items-center rounded-full px-3.5 text-sm font-bold ${
                  filter === id ? 'bg-[#121212] text-[#e4c88a]' : 'border border-[#e2d8c8] bg-white text-[#5a534a]'
                }`}
              >
                {label} · {counts[id]}
              </button>
            ))}
          </div>
          {!visible.length && (
            <p className="rounded-2xl border border-dashed border-[#cbbfa9] p-6 text-center text-sm font-bold text-[#5a534a]">
              {customers.length
                ? 'Nadie coincide con esa búsqueda.'
                : 'Aún no hay clientes. Crea el primero con "Nuevo".'}
            </p>
          )}
          <ul className="space-y-2">
            {visible.map((customer) => {
              const on = selected?.customer_id === customer.customer_id
              return (
                <li key={customer.customer_id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => open(customer)}
                    className={`flex w-full items-center gap-3 rounded-[18px] bg-white p-3 text-left ${on ? 'border-2 border-[#121212]' : 'border border-[#e2d8c8]'}`}
                  >
                    <span
                      className={`grid h-11 w-11 shrink-0 place-items-center rounded-[14px] font-serif text-xl font-bold italic ${
                        customer.promotion_used
                          ? 'bg-gradient-to-br from-[#e4c88a] to-[#a87d3f] text-[#121212]'
                          : 'bg-[#efe6d8] text-[#8b5e3c]'
                      }`}
                    >
                      {(customer.name || '?').charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-extrabold">
                        {customer.name}
                        {customer.alias && (
                          <span className="font-serif font-semibold italic text-[#8b5e3c]"> «{customer.alias}»</span>
                        )}
                        {isRepeated(customer.name) && phoneTail(customer.phone) && (
                          <span className="ml-1.5 rounded-md bg-[#efe6d8] px-1.5 py-0.5 text-[11px] font-bold text-[#5a534a]">
                            {phoneTail(customer.phone)}
                          </span>
                        )}
                      </span>
                      <span
                        className={`block truncate text-xs ${customer.promotion_used ? 'font-bold text-[#8b5e3c]' : 'text-[#5a534a]'}`}
                      >
                        {customer.promotion_used
                          ? 'Le toca corte a mitad de precio'
                          : `${customer.total_points || 0} pts · ${customer.total_cuts || 0} cortes`}
                      </span>
                    </span>
                    <StampDots count={Math.min(customer.promotion_visits || 0, 4)} />
                  </button>
                </li>
              )
            })}
          </ul>
        </section>

        {selected ? (
          <section
            className="space-y-4 rounded-[28px] bg-[#121212] p-5 text-[#f7f2ea] lg:sticky lg:top-6"
            aria-label="Ficha del cliente"
          >
            <button
              type="button"
              onClick={onCloseProfile}
              className="flex min-h-11 items-center gap-1 text-sm font-bold text-[#e4c88a] lg:hidden"
            >
              <ArrowLeft size={18} aria-hidden="true" /> Volver a la lista
            </button>
            <div className="flex flex-wrap items-center gap-4">
              <span className="grid h-16 w-16 shrink-0 place-items-center rounded-[20px] bg-gradient-to-br from-[#e4c88a] to-[#a87d3f] font-serif text-3xl font-bold italic text-[#121212]">
                {(selected.name || '?').charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="truncate font-serif text-[28px] font-bold italic leading-tight">{selected.name}</h3>
                {selected.alias && <p className="font-serif text-lg italic text-[#e4c88a]">«{selected.alias}»</p>}
                <p className="truncate text-sm text-[#b9ae9c]">
                  {[selected.phone, selected.email].filter(Boolean).join(' · ') || 'Sin datos de contacto'}
                </p>
              </div>
              <StampDots count={Math.min(selected.promotion_visits || 0, 4)} size="lg" />
            </div>
            {selected.promotion_used && (
              <p className="rounded-2xl bg-[#e4c88a]/15 p-3 text-sm font-bold text-[#e4c88a]">
                Su próximo corte sale a mitad de precio: se aplica solo al cobrar.
              </p>
            )}
            <div className="grid grid-cols-3 gap-2">
              {[
                ['Puntos', selected.total_points || 0],
                ['Cortes', selected.total_cuts || 0],
                ['Sellos', `${Math.min(selected.promotion_visits || 0, 4)}/4`],
              ].map(([label, value]) => (
                <div key={label} className="rounded-2xl bg-[#1d1b18] p-3">
                  <p className="text-xs text-[#b9ae9c]">{label}</p>
                  <p className="text-xl font-extrabold text-[#e4c88a]">{value}</p>
                </div>
              ))}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {onRegisterService && (
                <button
                  type="button"
                  onClick={() => onRegisterService(selected)}
                  className="min-h-12 rounded-2xl bg-[#e4c88a] px-4 font-extrabold text-[#121212]"
                >
                  Registrar servicio
                </button>
              )}
              {whatsappLink(selected.phone) && (
                <a
                  href={whatsappLink(selected.phone)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-[#f7f2ea]/20 px-4 font-extrabold"
                >
                  <MessageCircle size={18} aria-hidden="true" /> WhatsApp
                </a>
              )}
              {onAdjustPoints && (
                <button
                  type="button"
                  aria-expanded={tool === 'puntos'}
                  onClick={() => setTool(tool === 'puntos' ? '' : 'puntos')}
                  className="min-h-11 rounded-xl text-sm font-bold text-[#e4c88a]"
                >
                  Ajustar puntos
                </button>
              )}
              <button
                type="button"
                aria-expanded={tool === 'tarjeta'}
                onClick={() => setTool(tool === 'tarjeta' ? '' : 'tarjeta')}
                className="min-h-11 rounded-xl text-sm font-bold text-[#e4c88a]"
              >
                Emitir tarjeta QR/NFC
              </button>
            </div>
            {tool === 'tarjeta' && <CustomerCardIssuer customer={selected} onCustomerUpdated={onCustomerUpdated} />}
            {tool === 'puntos' && onAdjustPoints && (
              <PointAdjustmentForm
                customer={selected}
                onSubmit={onAdjustPoints}
                loading={adjustmentLoading}
                message={adjustmentMessage}
              />
            )}
          </section>
        ) : (
          <p className="hidden rounded-[28px] border border-dashed border-[#cbbfa9] p-10 text-center text-sm font-bold text-[#5a534a] lg:block">
            Elige un cliente para ver su ficha.
          </p>
        )}
      </div>

      {children}
    </div>
  )
}
