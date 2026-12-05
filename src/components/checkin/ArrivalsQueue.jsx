import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Banknote, Check, Nfc, QrCode, Smartphone } from 'lucide-react'
import { completeVisitCheckout, listPendingVisits } from '../../services/loyaltyService'
import { getBusinessDateKey } from '../../utils/businessTime'

const MY_STAFF_KEY = 'hairstyle_my_staff'
const POLL_MS = 10000
const money = (value) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(value || 0)

const minutesAgo = (iso) => {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  return minutes < 1 ? 'ahora mismo' : `hace ${minutes} min`
}

const readMyStaff = () => {
  try {
    return window.localStorage.getItem(MY_STAFF_KEY) || ''
  } catch {
    return ''
  }
}

const newOperationId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16))

// Cola "acaba de llegar": el cliente escanea el NFC/QR y aquí el profesional
// registra el servicio con dos toques (servicio + medio de pago).
export default function ArrivalsQueue({ staffMembers = [], catalog = [], onCompleted, defaultStaffId = '' }) {
  const [visits, setVisits] = useState([])
  const [error, setError] = useState('')
  const [myStaffId, setMyStaffId] = useState(() => defaultStaffId || readMyStaff())
  // La cuenta enlazada manda: cuando se conoce, se usa como "quién atiende".
  useEffect(() => {
    if (defaultStaffId) setMyStaffId(defaultStaffId)
  }, [defaultStaffId])
  const [choice, setChoice] = useState({}) // visitId -> serviceName
  const [busy, setBusy] = useState('')
  const [done, setDone] = useState(null)
  const operations = useRef({})
  const knownIds = useRef(new Set())

  const activeStaff = useMemo(() => staffMembers.filter((member) => member.active !== false), [staffMembers])
  const me = activeStaff.find((member) => member.id === myStaffId) || null
  const myServices = useMemo(() => {
    const offered = catalog.filter((item) => item.active !== false)
    const mine = me?.service_types?.length ? offered.filter((item) => me.service_types.includes(item.name)) : offered
    return mine
  }, [catalog, me])

  const load = useCallback(async () => {
    try {
      const rows = await listPendingVisits(getBusinessDateKey())
      const fresh = rows.some((row) => !knownIds.current.has(row.id))
      if (fresh && knownIds.current.size && navigator.vibrate) navigator.vibrate([120, 60, 120])
      knownIds.current = new Set(rows.map((row) => row.id))
      setVisits(rows)
      setError('')
    } catch (loadError) {
      setError(loadError.message)
    }
  }, [])

  useEffect(() => {
    load()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load()
    }, POLL_MS)
    const onVisible = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load])

  const pickMe = (id) => {
    setMyStaffId(id)
    try {
      window.localStorage.setItem(MY_STAFF_KEY, id)
    } catch {
      /* sin almacenamiento */
    }
  }

  const charge = async (visit, paymentMethod) => {
    const serviceType = choice[visit.id]
    if (!me || !serviceType) return
    operations.current[visit.id] ||= newOperationId()
    setBusy(visit.id)
    setError('')
    try {
      const service = await completeVisitCheckout({
        visitId: visit.id,
        staffId: me.id,
        serviceType,
        paymentMethod,
        operationId: operations.current[visit.id],
      })
      delete operations.current[visit.id]
      setVisits((current) => current.filter((item) => item.id !== visit.id))
      setDone({
        name: visit.customers?.name || 'Cliente',
        serviceType,
        paymentMethod,
        amount: service?.final_amount ?? service?.price,
      })
      onCompleted?.(service)
      window.setTimeout(() => setDone(null), 4000)
    } catch (chargeError) {
      setError(chargeError.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <section className="arrivals" aria-labelledby="arrivals-title">
      <header className="arrivals__head">
        <div>
          <h2 id="arrivals-title" className="arrivals__title">
            Llegadas de hoy
          </h2>
          <p className="arrivals__hint">
            {visits.length
              ? `${visits.length} por registrar`
              : 'Cuando un cliente escanee el NFC o el QR, aparece aquí.'}
          </p>
        </div>
        <label className="arrivals__me">
          <span>Atiende</span>
          <select value={myStaffId} onChange={(event) => pickMe(event.target.value)}>
            <option value="">¿Quién eres?</option>
            {activeStaff.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>
        </label>
      </header>

      {done && (
        <p role="status" className="arrivals__done">
          <Check size={18} aria-hidden="true" /> {done.name}: {done.serviceType} · {done.paymentMethod} ·{' '}
          {money(done.amount)}
        </p>
      )}
      {error && (
        <p role="alert" className="arrivals__error">
          {error}
        </p>
      )}

      <ul className="arrivals__list">
        {visits.map((visit) => {
          const selected = choice[visit.id]
          return (
            <li key={visit.id} className="arrival">
              <div className="arrival__who">
                <span className="arrival__avatar" aria-hidden="true">
                  {(visit.customers?.name || '?').trim().charAt(0).toUpperCase()}
                </span>
                <div>
                  <p className="arrival__name">{visit.customers?.name || 'Cliente'} acaba de llegar</p>
                  <p className="arrival__meta">
                    {visit.source === 'NFC' ? (
                      <Nfc size={14} aria-hidden="true" />
                    ) : (
                      <QrCode size={14} aria-hidden="true" />
                    )}
                    {minutesAgo(visit.created_at)}
                  </p>
                </div>
              </div>

              {!me ? (
                <p className="arrival__prompt">Elige arriba quién atiende para ver sus servicios.</p>
              ) : (
                <>
                  <div className="arrival__services" role="group" aria-label="Servicio">
                    {myServices.map((item) => (
                      <button
                        key={item.name}
                        type="button"
                        aria-pressed={selected === item.name}
                        className="arrival__service"
                        onClick={() => setChoice((current) => ({ ...current, [visit.id]: item.name }))}
                      >
                        <span>{item.name}</span>
                        <small>{item.price > 0 ? money(item.price) : 'Sin precio'}</small>
                      </button>
                    ))}
                  </div>
                  <div className="arrival__pay">
                    <button
                      type="button"
                      disabled={!selected || busy === visit.id}
                      onClick={() => charge(visit, 'Efectivo')}
                    >
                      <Banknote size={20} aria-hidden="true" /> Efectivo
                    </button>
                    <button
                      type="button"
                      disabled={!selected || busy === visit.id}
                      onClick={() => charge(visit, 'Nequi')}
                    >
                      <Smartphone size={20} aria-hidden="true" /> Nequi
                    </button>
                  </div>
                </>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
