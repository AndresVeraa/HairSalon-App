import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Banknote, Check, MessageCircle, Nfc, ScanLine, Search, Smartphone, UserRound, X } from 'lucide-react'
import {
  calculateServiceCheckout,
  completeStandaloneService,
  completeVisitCheckout,
  confirmCustomerPresent,
  getCustomerLoyaltySummary,
  listPendingVisits,
  lookupCustomerCard,
} from '../../services/loyaltyService'
import { parseCardScan } from '../../utils/cardLinks'
import { getBusinessDateKey } from '../../utils/businessTime'
import { phoneTail } from '../../utils/customerLabel'

const QrScanner = lazy(() => import('../loyalty/QrScanner'))
const nfcSupported = () => typeof window !== 'undefined' && 'NDEFReader' in window
const money = (value) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(value || 0)
const newOperationId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16))
const waLink = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '')
  if (digits.length < 7) return ''
  return `https://wa.me/${digits.length === 10 ? `57${digits}` : digits}`
}

// Registro rápido del salón: 1) quién (escanear tarjeta, buscar o sin tarjeta),
// 2) servicio, 3) Efectivo o Nequi. El descuento y el sello se aplican solos.
export default function QuickCharge({
  customers = [],
  staffMembers = [],
  catalog = [],
  myStaffId = '',
  startScanning = false,
  presetCustomerId = '',
  onClose,
  onDone,
  onFullForm,
}) {
  const [client, setClient] = useState(null)
  const [scanning, setScanning] = useState(startScanning)
  const [nfcOn, setNfcOn] = useState(false)
  const [query, setQuery] = useState('')
  const [walkInName, setWalkInName] = useState('')
  const [staffId, setStaffId] = useState(myStaffId || staffMembers[0]?.id || '')
  const [serviceName, setServiceName] = useState('')
  const [customPrice, setCustomPrice] = useState('')
  const [quote, setQuote] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null)
  const operation = useRef(newOperationId())
  const nfcRef = useRef(null)

  const staff = staffMembers.find((member) => member.id === staffId) || null
  const services = useMemo(() => {
    const offered = catalog.filter((item) => item.active !== false)
    return staff?.service_types?.length ? offered.filter((item) => staff.service_types.includes(item.name)) : offered
  }, [catalog, staff])
  const service = services.find((item) => item.name === serviceName) || null
  const basePrice = service?.price > 0 ? Number(service.price) : Math.round(Number(customPrice) || 0)

  useEffect(() => () => nfcRef.current?.abort(), [])
  useEffect(() => {
    const onKey = (event) => event.key === 'Escape' && onClose?.()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const pickCustomer = async (row) => {
    setScanning(false)
    setError('')
    const base = customers.find((item) => (item.customer_id || item.id) === row.id) || {}
    const next = { ...base, ...row, id: row.id, visitId: '' }
    setClient(next)
    try {
      const [summary, visits] = await Promise.all([
        getCustomerLoyaltySummary(row.id).catch(() => null),
        listPendingVisits(getBusinessDateKey()).catch(() => []),
      ])
      const visit = visits.find((item) => item.customer_id === row.id)
      setClient((current) =>
        current?.id === row.id
          ? {
              ...current,
              promotion_visits: summary?.promotion_visits ?? current.promotion_visits,
              promotion_used: summary?.promotion_used ?? current.promotion_used,
              visitId: visit?.id || '',
            }
          : current,
      )
    } catch {
      /* el cobro funciona igual sin el resumen */
    }
  }

  useEffect(() => {
    if (!presetCustomerId) return
    const found = customers.find((item) => (item.customer_id || item.id) === presetCustomerId)
    if (found) pickCustomer({ id: presetCustomerId, name: found.name, phone: found.phone })
    // Solo al abrir con un cliente ya elegido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetCustomerId])

  const handleScan = async (raw) => {
    const scan = parseCardScan(raw)
    if (scan.type !== 'card') {
      setError(
        scan.type === 'checkin'
          ? 'Ese es el QR del mostrador. Escanea el QR de la tarjeta del cliente.'
          : scan.reason || 'Código no válido.',
      )
      return
    }
    setScanning(false)
    try {
      const matches = await lookupCustomerCard(scan.token)
      if (!matches?.length) return setError('Tarjeta desconocida o revocada.')
      pickCustomer(matches[0])
    } catch (lookupError) {
      setError(lookupError.message)
    }
  }

  const readNfc = async () => {
    if (nfcOn) {
      nfcRef.current?.abort()
      return setNfcOn(false)
    }
    try {
      const controller = new AbortController()
      nfcRef.current = controller
      const reader = new window.NDEFReader()
      await reader.scan({ signal: controller.signal })
      setNfcOn(true)
      reader.onreading = ({ message }) => {
        const record = message.records.find((item) => item.recordType === 'url' || item.recordType === 'text')
        if (!record) return setError('Esa etiqueta no es una tarjeta Hair Style.')
        controller.abort()
        setNfcOn(false)
        handleScan(new TextDecoder(record.encoding || 'utf-8').decode(record.data))
      }
    } catch {
      setNfcOn(false)
      setError('No se pudo activar el NFC. Usa la cámara.')
    }
  }

  // Precio final con el 50% o el canje pendiente, calculado por el servidor.
  useEffect(() => {
    let active = true
    setQuote(null)
    if (!serviceName || !staffId || !basePrice) return undefined
    if (!client?.id) {
      setQuote({ final_amount: basePrice, discount_percentage: 0 })
      return undefined
    }
    calculateServiceCheckout({ customerId: client.id, staffId, serviceType: serviceName, originalPrice: basePrice })
      .then((result) => active && setQuote(result || { final_amount: basePrice, discount_percentage: 0 }))
      .catch(() => active && setQuote({ final_amount: basePrice, discount_percentage: 0 }))
    return () => {
      active = false
    }
  }, [client?.id, client?.visitId, staffId, serviceName, basePrice])

  const charge = async (paymentMethod) => {
    if (!staff || !serviceName || !basePrice || !quote) return
    setBusy(true)
    setError('')
    try {
      // Un servicio sin precio en el catálogo se cobra con el precio escrito a mano;
      // el cobro de visita solo acepta precios del catálogo.
      const result =
        client?.visitId && service?.price > 0
          ? await completeVisitCheckout({
              visitId: client.visitId,
              staffId: staff.id,
              serviceType: serviceName,
              paymentMethod,
              operationId: operation.current,
            })
          : await completeStandaloneService({
              operationId: operation.current,
              customerId: client?.id || null,
              clientName: client?.name || walkInName.trim() || 'Cliente',
              staffId: staff.id,
              serviceType: serviceName,
              originalPrice: basePrice,
              expectedFinalAmount: quote.final_amount,
              paymentMethod,
              notes: 'Registro rápido',
            })
      operation.current = newOperationId()
      setDone({
        name: client?.name || walkInName.trim() || 'Cliente',
        serviceName,
        paymentMethod,
        amount: result?.final_amount ?? result?.price ?? quote.final_amount,
        discount: Number(quote.discount_percentage) || 0,
        stamp: false,
      })
      // El sello solo se suma con el primer corte del día: se confirma con el resumen.
      if (client?.id) {
        getCustomerLoyaltySummary(client.id)
          .then((summary) => {
            const before = Math.min(client.promotion_visits || 0, 4)
            if ((summary?.promotion_visits || 0) > before) {
              setDone((current) => current && { ...current, stamp: true, stamps: summary.promotion_visits })
            }
          })
          .catch(() => {})
      }
      onDone?.(result, client?.id || '')
    } catch (chargeError) {
      setError(chargeError.message)
    } finally {
      setBusy(false)
    }
  }

  const confirmPresent = async () => {
    setError('')
    try {
      const visit = await confirmCustomerPresent(client.id)
      setClient((current) => (current ? { ...current, visitId: visit?.id || current.visitId } : current))
    } catch (presentError) {
      setError(presentError.message)
    }
  }

  const restart = () => {
    setDone(null)
    setClient(null)
    setServiceName('')
    setCustomPrice('')
    setWalkInName('')
    setQuery('')
  }

  const q = query.trim().toLowerCase()
  const results = q
    ? customers
        .filter(
          (item) =>
            item.name?.toLowerCase().includes(q) ||
            item.alias?.toLowerCase().includes(q) ||
            String(item.phone || '').includes(q),
        )
        .slice(0, 5)
    : []
  const stamps = Math.min(client?.promotion_visits || 0, 4)
  const chosen = Boolean(client) || walkInName.trim().length > 0

  return (
    <div className="quick-charge" role="dialog" aria-modal="true" aria-labelledby="qc-title">
      <div className="quick-charge__panel">
        <header className="flex items-center justify-between gap-3">
          <h2 id="qc-title" className="font-serif text-2xl font-bold italic">
            {done ? 'Listo' : 'Registrar servicio'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="grid h-11 w-11 place-items-center rounded-full bg-white/5"
          >
            <X size={20} />
          </button>
        </header>

        {done ? (
          <div className="flex flex-col items-center py-6 text-center">
            <span className="quick-charge__check">
              <Check size={40} strokeWidth={3} aria-hidden="true" />
            </span>
            <p className="mt-5 text-lg font-extrabold">{done.name}</p>
            <p className="text-[#b9ae9c]">
              {done.serviceName} · {done.paymentMethod}
            </p>
            <p className="mt-2 text-4xl font-extrabold text-[#e4c88a]">{money(done.amount)}</p>
            {done.discount > 0 && <p className="mt-1 text-sm font-bold">Se aplicó el {done.discount}% de descuento</p>}
            {done.stamp && <p className="mt-1 text-sm text-[#b9ae9c]">Se sumó un sello: lleva {done.stamps}/4</p>}
            <div className="mt-8 grid w-full grid-cols-2 gap-3">
              <button
                type="button"
                onClick={restart}
                className="h-14 rounded-2xl border border-white/15 font-extrabold"
              >
                Registrar otro
              </button>
              <button
                type="button"
                onClick={onClose}
                className="h-14 rounded-2xl bg-[#e4c88a] font-extrabold text-[#121212]"
              >
                Terminar
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* 1. Quién */}
            {!client ? (
              <section className="space-y-3" aria-label="Cliente">
                <button
                  type="button"
                  onClick={() => {
                    setError('')
                    setScanning((value) => !value)
                  }}
                  className="flex h-16 w-full items-center justify-center gap-3 rounded-2xl bg-[#e4c88a] text-lg font-extrabold text-[#121212]"
                >
                  <ScanLine size={24} aria-hidden="true" /> {scanning ? 'Cerrar cámara' : 'Escanear tarjeta'}
                </button>
                {scanning && (
                  <div className="rounded-2xl bg-black/30 p-2">
                    <Suspense fallback={<p className="p-4 text-sm text-[#b9ae9c]">Abriendo cámara…</p>}>
                      <QrScanner onScan={handleScan} onError={() => {}} />
                    </Suspense>
                    {nfcSupported() && (
                      <button
                        type="button"
                        onClick={readNfc}
                        className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#e4c88a]/40 font-bold text-[#e4c88a]"
                      >
                        <Nfc size={18} aria-hidden="true" /> {nfcOn ? 'Acerca la tarjeta…' : 'Leer con NFC'}
                      </button>
                    )}
                  </div>
                )}
                <label className="flex h-12 items-center gap-2 rounded-xl bg-white/5 px-3">
                  <Search size={18} className="text-[#b9ae9c]" aria-hidden="true" />
                  <span className="sr-only">Buscar cliente</span>
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Buscar por nombre o celular"
                    className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[#8a8173]"
                  />
                </label>
                {results.length > 0 && (
                  <ul className="space-y-1.5">
                    {results.map((item) => (
                      <li key={item.customer_id || item.id}>
                        <button
                          type="button"
                          onClick={() =>
                            pickCustomer({ id: item.customer_id || item.id, name: item.name, phone: item.phone })
                          }
                          className="flex min-h-12 w-full items-center gap-3 rounded-xl bg-white/5 px-3 text-left"
                        >
                          <span className="quick-charge__avatar">{item.name?.charAt(0).toUpperCase()}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-bold">
                              {item.name}
                              {item.alias && <span className="font-serif italic text-[#e4c88a]"> «{item.alias}»</span>}
                            </span>
                            <span className="block text-xs text-[#8a8173]">
                              {phoneTail(item.phone) || 'Sin celular'}
                            </span>
                          </span>
                          <span className="text-xs text-[#b9ae9c]">{Math.min(item.promotion_visits || 0, 4)}/4</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <label className="flex h-12 items-center gap-2 rounded-xl border border-dashed border-white/15 px-3">
                  <UserRound size={18} className="text-[#b9ae9c]" aria-hidden="true" />
                  <span className="sr-only">Cliente sin tarjeta</span>
                  <input
                    value={walkInName}
                    onChange={(event) => setWalkInName(event.target.value)}
                    placeholder="Sin tarjeta: nombre (opcional)"
                    className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[#8a8173]"
                  />
                </label>
              </section>
            ) : (
              <section className="quick-charge__client" aria-label="Cliente elegido">
                <span className="quick-charge__avatar quick-charge__avatar--lg">
                  {client.name?.charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-extrabold leading-tight">
                    {client.name}
                    {client.alias && (
                      <span className="font-serif font-semibold italic text-[#e4c88a]"> «{client.alias}»</span>
                    )}
                  </span>
                  <span className="block text-xs text-[#b9ae9c]">
                    {stamps}/4 sellos · {client.total_points || 0} pts
                    {phoneTail(client.phone) ? ` · ${phoneTail(client.phone)}` : ''}
                    {client.visitId ? ' · llegó hoy' : ''}
                  </span>
                </span>
                {waLink(client.phone) && (
                  <a
                    href={waLink(client.phone)}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Escribir a ${client.name} por WhatsApp`}
                    className="grid h-11 w-11 place-items-center rounded-full bg-[#25d366]/15 text-[#5fe08f]"
                  >
                    <MessageCircle size={20} />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setClient(null)}
                  className="min-h-11 px-2 text-sm font-bold text-[#e4c88a]"
                >
                  Cambiar
                </button>
                {client.promotion_used &&
                  (client.visitId ? (
                    <p className="quick-charge__promo">Hoy su corte sale a mitad de precio</p>
                  ) : (
                    <div className="quick-charge__promo space-y-2">
                      <p>
                        El 50% es solo para {client.alias || client.name?.split(' ')[0]}. ¿Está en la silla? Que escanee
                        el QR del mostrador, o confírmalo tú.
                      </p>
                      <button
                        type="button"
                        onClick={confirmPresent}
                        className="min-h-11 w-full rounded-xl bg-[#e4c88a] px-3 font-extrabold text-[#121212]"
                      >
                        Sí, es {client.alias || client.name?.split(' ')[0]}
                      </button>
                    </div>
                  ))}
              </section>
            )}

            {/* 2. Quién atiende y qué servicio */}
            {chosen && (
              <>
                <div className="mt-5">
                  <p className="mb-2 text-xs font-bold text-[#b9ae9c]">Atiende</p>
                  <div className="flex flex-wrap gap-2">
                    {staffMembers.map((member) => (
                      <button
                        key={member.id}
                        type="button"
                        aria-pressed={member.id === staffId}
                        onClick={() => {
                          setStaffId(member.id)
                          setServiceName('')
                        }}
                        className="quick-charge__chip"
                      >
                        {member.name}
                        {member.id === myStaffId ? ' (tú)' : ''}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mt-4" role="group" aria-label="Servicio">
                  <p className="mb-2 text-xs font-bold text-[#b9ae9c]">Servicio</p>
                  <div className="grid grid-cols-2 gap-2">
                    {services.map((item) => (
                      <button
                        key={item.name}
                        type="button"
                        aria-pressed={serviceName === item.name}
                        onClick={() => setServiceName(item.name)}
                        className="quick-charge__service"
                      >
                        <span>{item.name}</span>
                        <small>{item.price > 0 ? money(item.price) : 'Precio a mano'}</small>
                      </button>
                    ))}
                  </div>
                  {service && !(service.price > 0) && (
                    <label className="mt-2 flex h-12 items-center gap-2 rounded-xl bg-white/5 px-3">
                      <span className="text-sm font-bold text-[#b9ae9c]">Precio $</span>
                      <input
                        inputMode="numeric"
                        value={customPrice}
                        onChange={(event) => setCustomPrice(event.target.value.replace(/\D/g, ''))}
                        className="h-full min-w-0 flex-1 bg-transparent text-base font-bold outline-none"
                      />
                    </label>
                  )}
                </div>

                {/* 3. Cobrar */}
                <div className="mt-5">
                  {quote && (
                    <p className="mb-2 text-center text-sm text-[#b9ae9c]">
                      Total{' '}
                      {Number(quote.discount_percentage) > 0 && (
                        <span className="mr-1 line-through">{money(basePrice)}</span>
                      )}
                      <b className="text-xl text-[#f7f2ea]">{money(quote.final_amount)}</b>
                      {Number(quote.discount_percentage) > 0 && (
                        <span className="ml-1 font-bold text-[#e4c88a]">−{Number(quote.discount_percentage)}%</span>
                      )}
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    {['Efectivo', 'Nequi'].map((method) => (
                      <button
                        key={method}
                        type="button"
                        disabled={!quote || busy}
                        onClick={() => charge(method)}
                        className="flex h-16 items-center justify-center gap-2 rounded-2xl bg-[#e4c88a] text-lg font-extrabold text-[#121212] disabled:bg-white/10 disabled:text-[#6f675b]"
                      >
                        {method === 'Efectivo' ? (
                          <Banknote size={22} aria-hidden="true" />
                        ) : (
                          <Smartphone size={22} aria-hidden="true" />
                        )}{' '}
                        {method}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-center text-xs text-[#8a8173]">
                    {!serviceName
                      ? 'Toca el servicio y luego cómo pagó.'
                      : busy
                        ? 'Registrando…'
                        : 'Un toque y queda registrado.'}
                  </p>
                </div>
              </>
            )}
          </>
        )}

        {!done && onFullForm && (
          <button
            type="button"
            onClick={onFullForm}
            className="mt-4 min-h-11 w-full text-center text-xs font-bold text-[#8a8173] underline"
          >
            ¿Otra fecha, nota o precio especial? Usar el formulario completo
          </button>
        )}
        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-[#fbeae6] p-3 text-sm font-bold text-[#8a2a1b]">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
