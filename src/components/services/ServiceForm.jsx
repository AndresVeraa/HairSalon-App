import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { parseCardScan } from '../../utils/cardLinks'

const QrScanner = lazy(() => import('../loyalty/QrScanner'))

const toDateTimeInputValue = (date) => {
  if (!date) return ''
  const parsed = new Date(date)
  if (Number.isNaN(parsed.getTime())) return ''
  const offset = parsed.getTimezoneOffset()
  return new Date(parsed.getTime() - offset * 60 * 1000).toISOString().slice(0, 16)
}

export default function ServiceForm({
  initialService,
  customers = [],
  staffMembers = [],
  serviceTypes = [],
  onSubmit,
  onCancel,
  onLookup,
  onCalculate,
  error,
}) {
  const [operationId] = useState(() => crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`)
  const [customerId, setCustomerId] = useState(initialService?.customerId || '')
  const [customerSearch, setCustomerSearch] = useState('')
  const [confirmedCustomerId, setConfirmedCustomerId] = useState(initialService?.customerId || '')
  const [noCustomerConfirmed, setNoCustomerConfirmed] = useState(false)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [identificationMessage, setIdentificationMessage] = useState('')
  const [nfcMessage, setNfcMessage] = useState('')
  const [nfcScanning, setNfcScanning] = useState(false)
  const [staffSelection, setStaffSelection] = useState(
    initialService?.staff || staffMembers[0]?.id || staffMembers[0] || '',
  )
  const [serviceType, setServiceType] = useState(initialService?.type || serviceTypes[0] || 'Corte')
  const [price, setPrice] = useState(initialService?.price ? String(initialService.price) : '')
  const [checkoutQuote, setCheckoutQuote] = useState(null)
  const [quoteError, setQuoteError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [saving, setSaving] = useState(false)
  const readerRef = useRef(null)

  useEffect(() => () => {
    readerRef.current?.abort().catch(() => {})
  }, [])

  useEffect(() => {
    if (!staffSelection && staffMembers.length) {
      setStaffSelection(typeof staffMembers[0] === 'string' ? staffMembers[0] : staffMembers[0].id)
    }
  }, [staffMembers, staffSelection])

  useEffect(() => {
    if (!onCalculate || !price || Number(price) < 0 || !staffSelection) {
      setCheckoutQuote(null)
      setQuoteError('')
      return undefined
    }
    let active = true
    setCheckoutQuote(null)
    setQuoteError('')
    onCalculate({
      customerId: customerId || null,
      staffId: staffSelection,
      serviceType,
      originalPrice: Number(price),
    })
      .then((quote) => {
        if (active) setCheckoutQuote(quote)
      })
      .catch((error) => {
        if (active) setQuoteError(error.message)
      })
    return () => {
      active = false
    }
  }, [customerId, onCalculate, price, serviceType, staffSelection])

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (customerId && confirmedCustomerId !== customerId) {
      setSubmitError('Confirma el cliente identificado antes de guardar.')
      return
    }
    if (!customerId && !noCustomerConfirmed) {
      setSubmitError('Confirma que guardarás este servicio sin vincular un cliente.')
      return
    }
    if (onCalculate && !checkoutQuote) {
      setSubmitError('Espera a que se calcule el precio antes de guardar.')
      return
    }
    setSaving(true)
    setSubmitError('')
    try {
      await onSubmit(new FormData(event.currentTarget))
    } catch (error) {
      setSubmitError(error.message)
      if (onCalculate) {
        try {
          const updatedQuote = await onCalculate({
            customerId: customerId || null,
            staffId: staffSelection,
            serviceType,
            originalPrice: Number(price),
          })
          setCheckoutQuote(updatedQuote)
        } catch (quoteFailure) {
          setQuoteError(quoteFailure.message)
        }
      }
    } finally {
      setSaving(false)
    }
  }

  const resolveToken = async (token) => {
    setScannerOpen(false)
    const scan = parseCardScan(token)
    if (scan.type !== 'card') {
      setIdentificationMessage(scan.type === 'enroll' ? 'Ese es el QR de registro, no una tarjeta de cliente.' : scan.reason)
      return
    }
    const normalizedToken = scan.token
    if (!onLookup) {
      setIdentificationMessage('La búsqueda autorizada no está disponible.')
      return
    }
    try {
      const matches = await onLookup(normalizedToken)
      if (!matches.length) {
        setIdentificationMessage('Tarjeta desconocida o revocada.')
        setCustomerId('')
        setConfirmedCustomerId('')
        return
      }
      setCustomerId(matches[0].id)
      setConfirmedCustomerId('')
      setIdentificationMessage(`Cliente identificado: ${matches[0].name}. Confirme antes de guardar.`)
    } catch (error) {
      setIdentificationMessage(error.message)
    }
  }

  const startNfc = async () => {
    if (nfcScanning) {
      readerRef.current?.abort().catch(() => {})
      readerRef.current = null
      setNfcScanning(false)
      setNfcMessage('Lectura NFC cancelada.')
      return
    }
    if (!('NDEFReader' in window)) {
      setNfcMessage('NFC no disponible. Use QR o búsqueda manual.')
      return
    }
    try {
      const reader = new window.NDEFReader()
      readerRef.current = reader
      await reader.scan()
      setNfcScanning(true)
      setNfcMessage('Acerca la tarjeta NFC al teléfono...')
      reader.onreading = ({ message }) => {
        for (const record of message.records) {
          if (record.recordType === 'url') {
            reader.abort().catch(() => {})
            readerRef.current = null
            setNfcScanning(false)
            setNfcMessage('Esta etiqueta es de inscripción, no identifica una tarjeta de cliente.')
            return
          }
          if (record.recordType !== 'text') continue
          const value = new TextDecoder(record.encoding || 'utf-8').decode(record.data).trim()
          if (value) {
            reader.onreading = null
            reader.abort().catch(() => {})
            readerRef.current = null
            setNfcScanning(false)
            resolveToken(value)
            return
          }
        }
      }
      reader.onreadingerror = () => {
        reader.abort().catch(() => {})
        readerRef.current = null
        setNfcScanning(false)
        setNfcMessage('No se pudo leer la tarjeta. Intenta de nuevo o usa el QR.')
      }
    } catch (error) {
      setNfcMessage(error.message)
      setNfcScanning(false)
      readerRef.current = null
    }
  }
  return (
    <div className="mx-auto max-w-xl">
      <div className="rounded-[28px] border border-[#e2d8c8] bg-white p-5 sm:p-7">
        <h2
          id={initialService ? 'edit-service-title' : undefined}
          className="mb-6 text-left font-serif text-[30px] font-bold italic leading-tight"
        >
          {initialService ? 'Editar Registro' : 'Nuevo Registro'}
        </h2>
        <form
          onSubmit={handleSubmit}
          className="space-y-5"
        >
          <input type="hidden" name="operationId" value={operationId} />
          {checkoutQuote && (
            <input type="hidden" name="expectedFinalAmount" value={checkoutQuote.final_amount} />
          )}
          <fieldset disabled={saving} className="min-w-0 space-y-6 disabled:opacity-70">
          <div className="text-left space-y-2">
            <label className="text-xs font-bold text-[#5a534a]">
              Nombre del Cliente
            </label>
            <input
              name="client"
              required
              defaultValue={initialService?.client || ''}
              placeholder="Escribe el nombre..."
              className="w-full min-w-0 rounded-xl border border-[#e2d8c8] bg-[#f7f2ea] px-4 py-3 text-base font-bold outline-none focus:border-[#8b5e3c] focus:ring-2 focus:ring-[#c9a15c]/40"
            />
          </div>
          {checkoutQuote && (
            <div className="rounded-2xl bg-[#f7f2ea] p-4 text-left text-sm">
              <p>Precio original: <strong>${Number(checkoutQuote.original_price).toLocaleString('es-CO')}</strong></p>
              <p>Descuento: <strong>{Number(checkoutQuote.discount_percentage)}% · ${Number(checkoutQuote.discount_amount).toLocaleString('es-CO')}</strong></p>
              <p>Valor a cobrar: <strong>${Number(checkoutQuote.final_amount).toLocaleString('es-CO')}</strong></p>
            </div>
          )}
          {quoteError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{quoteError}</p>}
          <div className="grid grid-cols-1 gap-4 text-left sm:grid-cols-2">
            <label className="space-y-2">
              <span className="text-xs font-bold text-[#5a534a]">¿Quién atendió?</span>
              <select
                name="staff"
                required
                value={staffSelection}
                onChange={(event) => setStaffSelection(event.target.value)}
                className="w-full min-w-0 rounded-xl border border-[#e2d8c8] bg-[#f7f2ea] px-4 py-3 text-base font-bold outline-none focus:border-[#8b5e3c] focus:ring-2 focus:ring-[#c9a15c]/40"
              >
                {!staffSelection && <option value="">Selecciona un profesional</option>}
                {staffMembers.map((item) => {
                  const value = typeof item === 'string' ? item : item.id
                  const label = typeof item === 'string' ? item : item.name
                  return <option key={value} value={value}>{label}</option>
                })}
              </select>
            </label>
            <label className="space-y-2">
              <span className="text-xs font-bold text-[#5a534a]">Servicio</span>
              <select
                name="type"
                required
                value={serviceType}
                onChange={(event) => setServiceType(event.target.value)}
                className="w-full min-w-0 rounded-xl border border-[#e2d8c8] bg-[#f7f2ea] px-4 py-3 text-base font-bold outline-none focus:border-[#8b5e3c] focus:ring-2 focus:ring-[#c9a15c]/40"
              >
                {serviceTypes.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="block text-left space-y-2">
            <span className="text-xs font-bold text-[#5a534a]">Fecha y hora</span>
            <input
              name="date"
              type="datetime-local"
              required
              defaultValue={toDateTimeInputValue(initialService?.date || new Date())}
              className="w-full min-w-0 rounded-xl border border-[#e2d8c8] bg-[#f7f2ea] px-4 py-3 text-base font-bold outline-none focus:border-[#8b5e3c] focus:ring-2 focus:ring-[#c9a15c]/40"
            />
            <span className="block text-[10px] font-medium text-slate-400">
              Barbería: Corte $18.000 · Corte + barba $23.000
            </span>
          </label>
          <label className="block text-left space-y-2">
            <span className="text-xs font-bold text-[#5a534a]">
              Cliente de fidelidad
            </span>
            <div className="mb-2 flex flex-wrap gap-2">
              <button type="button" onClick={startNfc} className="min-h-11 rounded-xl border border-[#cbbfa9] px-4 text-sm font-extrabold">{nfcScanning ? 'Detener NFC' : 'Leer NFC'}</button>
              <button type="button" onClick={() => setScannerOpen((value) => !value)} className="min-h-11 rounded-xl bg-[#121212] px-4 text-sm font-extrabold text-[#e4c88a]">
                {scannerOpen ? 'Cerrar QR' : 'Escanear QR'}
              </button>
              <button type="button" onClick={() => { setCustomerId(''); setConfirmedCustomerId(''); setNoCustomerConfirmed(false); setIdentificationMessage('Selección borrada.') }} className="min-h-11 rounded-xl bg-[#f3ede3] px-4 text-sm font-bold text-[#5a534a]">Borrar selección</button>
            </div>
            {scannerOpen && (
              <div className="mb-2 rounded-2xl border border-[#c9a15c]/20 p-2">
                <Suspense fallback={<p className="p-3 text-sm text-slate-500">Cargando lector QR...</p>}>
                  <QrScanner onScan={resolveToken} onError={(error) => setIdentificationMessage(error.message)} />
                </Suspense>
              </div>
            )}
            {nfcMessage && <p role="status" className="mb-2 text-xs font-bold text-[#8b5e3c]">{nfcMessage}</p>}
            {identificationMessage && <p role="status" className="mb-2 text-xs font-bold text-[#8b5e3c]">{identificationMessage}</p>}
            {customerId && (
              <div className="mb-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
                <p>Cliente identificado: <strong>{customers.find((customer) => customer.customer_id === customerId)?.name || 'Cliente'}</strong></p>
                {confirmedCustomerId === customerId ? (
                  <p className="mt-1 font-bold">Cliente confirmado.</p>
                ) : (
                  <button type="button" onClick={() => setConfirmedCustomerId(customerId)} className="mt-2 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-black text-white">
                    Confirmar cliente
                  </button>
                )}
              </div>
            )}
            <input
              type="search"
              value={customerSearch}
              onChange={(event) => setCustomerSearch(event.target.value)}
              placeholder="Buscar cliente por nombre o teléfono"
              aria-label="Buscar cliente de fidelidad"
              className="mb-2 w-full min-w-0 rounded-xl border border-[#e2d8c8] bg-[#f7f2ea] px-4 py-3 text-base font-bold"
            />
            <select
              name="customerId"
              value={customerId}
              onChange={(event) => {
                setCustomerId(event.target.value)
                setConfirmedCustomerId(event.target.value)
                setNoCustomerConfirmed(false)
              }}
              className="w-full min-w-0 rounded-xl border border-[#e2d8c8] bg-[#f7f2ea] px-4 py-3 text-base font-bold outline-none focus:border-[#8b5e3c] focus:ring-2 focus:ring-[#c9a15c]/40"
            >
              <option value="">Sin tarjeta asociada</option>
              {customers.filter((customer) =>
                `${customer.name} ${customer.phone || ''}`.toLowerCase().includes(customerSearch.toLowerCase()),
              ).map((customer) => (
                <option key={customer.customer_id} value={customer.customer_id}>
                  {customer.name} ({customer.total_points} pts)
                </option>
              ))}
            </select>
          </label>
          {!customerId && (
            <label className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              <input
                type="checkbox"
                checked={noCustomerConfirmed}
                onChange={(event) => setNoCustomerConfirmed(event.target.checked)}
              />
              <span>Registrar este servicio sin vincularlo a una cuenta de fidelidad.</span>
            </label>
          )}
          <div className="grid grid-cols-1 gap-4 text-left sm:grid-cols-2">
            <label className="space-y-2">
              <span className="text-xs font-bold text-[#5a534a]">Pago</span>
              <select
                name="paymentMethod"
                defaultValue={initialService?.paymentMethod || 'Efectivo'}
                className="w-full min-w-0 rounded-xl border border-[#e2d8c8] bg-[#f7f2ea] px-4 py-3 text-base font-bold outline-none focus:border-[#8b5e3c] focus:ring-2 focus:ring-[#c9a15c]/40"
              >
                <option>Efectivo</option>
                <option>Nequi</option>
              </select>
            </label>
            <label className="space-y-2">
              <span className="text-xs font-bold text-[#5a534a]">Precio Cobrado ($)</span>
              <input
                name="price"
                type="number"
                min="0"
                required
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                placeholder="0"
                className="w-full min-w-0 rounded-xl border border-[#e2d8c8] bg-[#f7f2ea] px-4 py-3 text-base font-bold outline-none focus:border-[#8b5e3c] focus:ring-2 focus:ring-[#c9a15c]/40 text-xl"
              />
            </label>
          </div>
          <label className="block text-left space-y-2">
            <span className="text-xs font-bold text-[#5a534a]">Notas</span>
            <textarea
              name="notes"
              defaultValue={initialService?.notes || ''}
              className="w-full min-w-0 rounded-xl border border-[#e2d8c8] bg-[#f7f2ea] px-4 py-3 text-base font-bold outline-none focus:border-[#8b5e3c] focus:ring-2 focus:ring-[#c9a15c]/40 font-medium"
              rows="3"
            />
          </label>
          <div className="flex gap-4 pt-6">
            <button
              type="button"
              onClick={onCancel}
              className="h-14 flex-1 rounded-2xl border border-[#cbbfa9] font-extrabold text-[#5a534a]"
            >
              Cerrar
            </button>
            <button
              type="submit"
              disabled={saving || Boolean(onCalculate && !checkoutQuote)}
              className="h-14 flex-[2] rounded-2xl bg-[#121212] font-extrabold text-[#e4c88a] disabled:opacity-50"
            >
              {saving ? 'Guardando...' : initialService ? 'Guardar Cambios' : 'Guardar Registro'}
            </button>
          </div>
          </fieldset>
          {(submitError || error) && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{submitError || error}</p>}
        </form>
      </div>
    </div>
  )
}
