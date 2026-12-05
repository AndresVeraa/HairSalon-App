import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { parseCardScan } from '../../utils/cardLinks'
import { UserRound, UserCheck } from 'lucide-react'
import { getServiceDurationMinutes } from '../../utils/serviceRules'

const QrScanner = lazy(() => import('../loyalty/QrScanner'))

export default function WalkInForm({ customers, staffMembers, serviceTypes, onLookup, onSubmit, loading, error }) {
  const [customerId, setCustomerId] = useState('')
  const [confirmedCustomerId, setConfirmedCustomerId] = useState('')
  const [customerSearch, setCustomerSearch] = useState('')
  const [clientName, setClientName] = useState('')
  const [serviceType, setServiceType] = useState(serviceTypes[0] || 'Corte')
  const [staffId, setStaffId] = useState(staffMembers[0]?.id || '')
  const [scannerOpen, setScannerOpen] = useState(false)
  const [nfcMessage, setNfcMessage] = useState('')
  const [nfcScanning, setNfcScanning] = useState(false)
  const [lookupMessage, setLookupMessage] = useState('')
  const activeRef = useRef(true)
  const readerRef = useRef(null)

  useEffect(() => {
    activeRef.current = true
    return () => {
      activeRef.current = false
      readerRef.current?.abort().catch(() => {})
    }
  }, [])

  useEffect(() => {
    if (!staffId && staffMembers.length) setStaffId(staffMembers[0].id)
  }, [staffId, staffMembers])

  const selectCustomer = (event) => {
    const id = event.target.value
    setCustomerId(id)
    const customer = customers.find((item) => item.customer_id === id)
    if (customer) {
      setClientName(customer.name)
      setConfirmedCustomerId(id)
    } else {
      setConfirmedCustomerId('')
    }
  }

  const resolveToken = async (token) => {
    setScannerOpen(false)
    setLookupMessage('')
    const scan = parseCardScan(token)
    if (scan.type !== 'card') {
      setLookupMessage(scan.type === 'enroll' ? 'Ese es el QR de registro, no una tarjeta de cliente.' : scan.reason)
      return
    }
    const normalizedToken = scan.token
    try {
      if (!onLookup) throw new Error('La búsqueda autorizada no está disponible.')
      const matches = await onLookup(normalizedToken)
      const matched = matches[0]
      if (!matched) {
        setLookupMessage('La tarjeta no está registrada. Puede registrar al cliente como nuevo o revisar el identificador.')
        setCustomerId('')
        setConfirmedCustomerId('')
        setClientName('')
        return
      }
      setCustomerId(matched.id)
      setConfirmedCustomerId('')
      setClientName(matched.name)
      setLookupMessage(`Cliente identificado: ${matched.name}. Confirme antes de guardar.`)
    } catch (error) {
      setLookupMessage(error.message)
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
      setNfcMessage('Este navegador no permite NFC web. Use QR o búsqueda manual.')
      return
    }
    try {
      const reader = new window.NDEFReader()
      readerRef.current = reader
      await reader.scan()
      setNfcScanning(true)
      setNfcMessage('Acerca la tarjeta NFC al teléfono...')
      reader.onreading = ({ message }) => {
        if (!activeRef.current) return
        for (const record of message.records) {
          if (record.recordType === 'url') {
            reader.abort().catch(() => {})
            readerRef.current = null
            setNfcScanning(false)
            setNfcMessage('Esta etiqueta es de inscripción, no identifica una tarjeta de cliente.')
            return
          }
          if (record.recordType !== 'text' && record.recordType !== 'url') continue
          const decoder = new TextDecoder(record.encoding || 'utf-8')
          const value = decoder.decode(record.data).trim()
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
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (customerId && confirmedCustomerId !== customerId) {
          setLookupMessage('Confirma la identidad del cliente antes de continuar.')
          return
        }
        onSubmit({ customerId: customerId || null, clientName, serviceType, staffId, durationMinutes: getServiceDurationMinutes(serviceType) })
      }}
        className="rounded-[28px] border border-[#e2d8c8] bg-white p-5 text-left"
    >
      <div className="flex items-center gap-3">
        <UserCheck className="text-[#8b5e3c]" />
        <div>
          <p className="text-sm font-bold text-[#8b5e3c]">Atención inmediata</p>
          <h2 className="font-serif text-2xl font-bold italic">Registrar cliente sin cita</h2>
        </div>
      </div>
      <fieldset disabled={loading} className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2 disabled:opacity-70">
        <div className="sm:col-span-2">
          <p className="text-xs font-bold text-[#5a534a]">Identificar cliente</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={startNfc} className="min-h-11 rounded-xl border border-[#cbbfa9] px-4 text-sm font-extrabold">{nfcScanning ? 'Detener NFC' : 'Leer NFC'}</button>
            <button type="button" onClick={() => setScannerOpen((value) => !value)} className="min-h-11 rounded-xl bg-[#121212] px-4 text-sm font-extrabold text-[#e4c88a]">
              {scannerOpen ? 'Cerrar lector QR' : 'Escanear QR'}
            </button>
            <button type="button" onClick={() => { setCustomerId(''); setConfirmedCustomerId(''); setClientName(''); setLookupMessage('Selección de cliente borrada.'); }} className="min-h-11 rounded-xl bg-[#f3ede3] px-4 text-sm font-bold text-[#5a534a]">Borrar selección</button>
          </div>
          {nfcMessage && <p role="status" className="mt-2 text-xs font-bold text-[#8b5e3c]">{nfcMessage}</p>}
          {scannerOpen && (
            <div className="mt-3 rounded-2xl border border-[#c9a15c]/20 p-2">
              <Suspense fallback={<p className="p-3 text-sm text-slate-500">Cargando lector QR...</p>}>
                <QrScanner onScan={resolveToken} onError={(error) => setLookupMessage(error.message)} />
              </Suspense>
            </div>
          )}
          {lookupMessage && <p role="status" className="mt-2 text-sm font-bold text-[#8b5e3c]">{lookupMessage}</p>}
          {customerId && (
            <div className="mt-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
              <p>Cliente identificado: <strong>{clientName}</strong></p>
              {confirmedCustomerId === customerId ? (
                <p className="mt-1 font-bold">Cliente confirmado.</p>
              ) : (
                <button type="button" onClick={() => setConfirmedCustomerId(customerId)} className="mt-2 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-black text-white">
                  Confirmar cliente
                </button>
              )}
            </div>
          )}
        </div>
        <label className="text-xs font-bold text-[#5a534a]">
          Cliente identificado por NFC/QR
          <input
            type="search"
            value={customerSearch}
            onChange={(event) => setCustomerSearch(event.target.value)}
            placeholder="Buscar por nombre"
            aria-label="Buscar cliente por nombre"
            className="mt-1 w-full min-w-0 rounded-xl border border-[#e2d8c8] bg-[#f7f2ea] px-4 py-3 text-base font-bold outline-none focus:border-[#8b5e3c] focus:ring-2 focus:ring-[#c9a15c]/40"
          />
          <select value={customerId} onChange={selectCustomer} className="mt-1 w-full min-w-0 rounded-xl border border-[#e2d8c8] bg-[#f7f2ea] px-4 py-3 text-base font-bold outline-none focus:border-[#8b5e3c] focus:ring-2 focus:ring-[#c9a15c]/40">
            <option value="">Cliente nuevo / sin tarjeta</option>
            {customers
              .filter((customer) => customer.name.toLowerCase().includes(customerSearch.toLowerCase()))
              .map((customer) => <option key={customer.customer_id} value={customer.customer_id}>{customer.name}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-[#5a534a]">
          Nombre
          <span className="mt-2 flex items-center gap-2 rounded-xl bg-[#f7f2ea] px-3">
            <UserRound size={16} />
            <input required value={clientName} onChange={(event) => {
              const selectedCustomer = customers.find((customer) => customer.customer_id === customerId)
              setClientName(event.target.value)
              if (selectedCustomer && selectedCustomer.name !== event.target.value) {
                setCustomerId('')
                setConfirmedCustomerId('')
              }
            }} className="w-full bg-transparent py-3 font-bold outline-none" />
          </span>
        </label>
        <label className="text-xs font-bold text-[#5a534a]">
          Servicio
          <select value={serviceType} onChange={(event) => setServiceType(event.target.value)} className="mt-1 w-full min-w-0 rounded-xl border border-[#e2d8c8] bg-[#f7f2ea] px-4 py-3 text-base font-bold outline-none focus:border-[#8b5e3c] focus:ring-2 focus:ring-[#c9a15c]/40">
            {serviceTypes.map((service) => <option key={service}>{service}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-[#5a534a]">
          Profesional disponible
          <select required value={staffId} onChange={(event) => setStaffId(event.target.value)} className="mt-1 w-full min-w-0 rounded-xl border border-[#e2d8c8] bg-[#f7f2ea] px-4 py-3 text-base font-bold outline-none focus:border-[#8b5e3c] focus:ring-2 focus:ring-[#c9a15c]/40">
            <option value="">Selecciona un profesional</option>
            {staffMembers.map((staff) => <option key={staff.id} value={staff.id}>{staff.name}</option>)}
          </select>
        </label>
      </fieldset>
      {customerId && confirmedCustomerId !== customerId && (
        <p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-900">
          Confirma la identidad del cliente antes de agregarlo a la cola.
        </p>
      )}
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}
      <button disabled={loading || Boolean(customerId && confirmedCustomerId !== customerId)} className="mt-4 h-14 w-full rounded-2xl bg-[#121212] font-extrabold text-[#e4c88a] disabled:opacity-50">
        {loading ? 'Registrando...' : 'Agregar a la cola de espera'}
      </button>
    </form>
  )
}
