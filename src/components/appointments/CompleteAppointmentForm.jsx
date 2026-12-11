import { useEffect, useState } from 'react'

const money = (value) => `$${Number(value || 0).toLocaleString('es-CO')}`
const PAYMENTS = ['Efectivo', 'Nequi']

// Cobro de una cita: el precio viene del catálogo de servicios (se puede cambiar) y el
// servidor calcula el descuento (sello del 50 %, promociones) antes de registrar.
export default function CompleteAppointmentForm({
  appointment,
  onSubmit,
  onCancel,
  loading,
  error,
  onCalculate,
  catalog = [],
}) {
  const serviceName = appointment.service_type || appointment.type
  const catalogPrice = Number(catalog.find((item) => item.name === serviceName)?.price || 0)
  const [price, setPrice] = useState(catalogPrice > 0 ? String(catalogPrice) : '')
  const [paymentMethod, setPaymentMethod] = useState('Efectivo')
  const [notes, setNotes] = useState('')
  const [operationKey] = useState(() => `hair-style:appointment-checkout:${appointment.id}`)
  const [operationId] = useState(() => {
    const storedId = window.sessionStorage.getItem(operationKey)
    if (storedId) return storedId
    const nextId = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`
    window.sessionStorage.setItem(operationKey, nextId)
    return nextId
  })
  const [calculation, setCalculation] = useState(null)
  const [calculating, setCalculating] = useState(false)
  const [calculationError, setCalculationError] = useState('')
  const [noCustomerConfirmed, setNoCustomerConfirmed] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const hasCustomer = Boolean(appointment.customer_id || appointment.customerId)
  const validPrice = price !== '' && Number(price) > 0

  const quote = () =>
    onCalculate({
      customerId: appointment.customer_id || appointment.customerId || null,
      staffId: appointment.staff_id || appointment.staffId || null,
      serviceType: serviceName,
      originalPrice: Number(price),
    })

  useEffect(() => {
    if (!validPrice || !onCalculate) {
      setCalculation(null)
      setCalculationError('')
      return undefined
    }
    let active = true
    setCalculation(null)
    setCalculationError('')
    setCalculating(true)
    const timer = setTimeout(() => {
      quote()
        .then((value) => active && setCalculation(value))
        .catch((calcError) => active && setCalculationError(calcError.message))
        .finally(() => active && setCalculating(false))
    }, 350)
    return () => {
      active = false
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [price, appointment.id, onCalculate])

  const total = Number(calculation?.final_amount ?? price ?? 0)
  const discount = Number(calculation?.discount_amount || 0)
  const blockedReason = !validPrice
    ? 'Escribe el precio del servicio.'
    : onCalculate && calculating
      ? 'Calculando el valor…'
      : onCalculate && !calculation
        ? 'No se pudo calcular el valor. Revisa el precio.'
        : !hasCustomer && !noCustomerConfirmed
          ? 'Marca la casilla de abajo para cobrar sin cliente.'
          : ''

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (blockedReason || loading) {
      setSubmitError(blockedReason)
      return
    }
    setSubmitError('')
    try {
      await onSubmit({
        appointmentId: appointment.id,
        price: Number(price),
        expectedFinalAmount: Number(calculation?.final_amount ?? price),
        paymentMethod,
        notes,
        operationId,
      })
      window.sessionStorage.removeItem(operationKey)
    } catch (submitFailure) {
      setSubmitError(submitFailure.message)
      if (onCalculate) {
        try {
          setCalculation(await quote())
        } catch (quoteFailure) {
          setCalculationError(quoteFailure.message)
        }
      }
    }
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-3xl border-2 border-[#c9a15c]/50 bg-white p-5 text-left shadow-sm">
      <p className="font-sans text-lg font-extrabold text-[#121212]">
        Cobrar a {appointment.client || appointment.client_name}
      </p>
      <p className="text-[15px] text-[#5a534a]">
        {serviceName}
        {appointment.staffName ? ` · ${appointment.staffName}` : ''}
      </p>

      <fieldset disabled={loading} className="mt-4 min-w-0 space-y-4 disabled:opacity-70">
        <label className="block text-[15px] font-bold text-[#121212]">
          1. Precio del servicio
          <span className="mt-1.5 flex items-center rounded-xl border-2 border-[#121212]/15 bg-white px-4 focus-within:border-[#8b5e3c]">
            <span className="text-xl font-extrabold text-[#5a534a]">$</span>
            <input
              inputMode="numeric"
              value={price}
              onChange={(event) => setPrice(event.target.value.replace(/\D/g, ''))}
              placeholder="Ej: 20000"
              aria-label="Precio del servicio en pesos"
              className="min-h-14 w-full bg-transparent px-2 text-2xl font-extrabold text-[#121212] outline-none"
            />
          </span>
          {catalogPrice > 0 ? (
            <span className="mt-1 block text-sm font-normal text-[#5a534a]">
              Precio de la lista: {money(catalogPrice)}. Cámbialo si cobras otro valor.
            </span>
          ) : (
            <span className="mt-1 block text-sm font-normal text-[#8b5e3c]">
              Este servicio no tiene precio en la lista (Ajustes › Servicios). Escríbelo aquí.
            </span>
          )}
        </label>

        <div>
          <p className="text-[15px] font-bold text-[#121212]">2. ¿Cómo pagó?</p>
          <div className="mt-1.5 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Forma de pago">
            {PAYMENTS.map((method) => (
              <button
                key={method}
                type="button"
                role="radio"
                aria-checked={paymentMethod === method}
                onClick={() => setPaymentMethod(method)}
                className={`min-h-12 rounded-xl text-[16px] font-extrabold ${paymentMethod === method ? 'bg-[#121212] text-[#f7f2ea]' : 'border-2 border-[#121212]/15 text-[#121212]'}`}
              >
                {method}
              </button>
            ))}
          </div>
        </div>

        {!hasCustomer && (
          <label className="flex items-start gap-3 rounded-xl bg-[#fbf3e2] p-3 text-[15px] text-[#5a3d12]">
            <input
              type="checkbox"
              className="mt-1 h-5 w-5"
              checked={noCustomerConfirmed}
              onChange={(event) => setNoCustomerConfirmed(event.target.checked)}
            />
            <span>Esta cita no tiene tarjeta de cliente. Se cobra sin sellos ni puntos.</span>
          </label>
        )}

        <details className="text-sm text-[#5a534a]">
          <summary className="cursor-pointer font-bold">Agregar una nota (opcional)</summary>
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            className="mt-2 w-full rounded-xl border-2 border-[#121212]/15 px-3 py-2 text-base"
            rows="2"
          />
        </details>

        {validPrice && (
          <div className="rounded-2xl bg-[#f7f2ea] p-4">
            {discount > 0 && (
              <p className="text-[15px] text-[#3f3a33]">
                Precio {money(calculation.original_price)} · descuento {Number(calculation.discount_percentage)}%{' '}
                <b className="text-[#3d7a1e]">−{money(discount)}</b>
              </p>
            )}
            <p className="flex items-baseline justify-between gap-2">
              <span className="text-[15px] font-bold text-[#121212]">Valor a cobrar</span>
              <span className="text-3xl font-extrabold text-[#121212]">{calculating ? '…' : money(total)}</span>
            </p>
          </div>
        )}
      </fieldset>

      {(calculationError || error || submitError) && (
        <p role="alert" className="mt-3 rounded-xl bg-[#fbeae6] px-4 py-3 text-sm font-bold text-[#8a2a1b]">
          {submitError || error || calculationError}
        </p>
      )}

      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row">
        <button
          type="button"
          disabled={loading}
          onClick={onCancel}
          className="min-h-12 rounded-xl border-2 border-[#121212]/15 px-5 text-[15px] font-bold text-[#5a534a] disabled:opacity-50"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={loading || Boolean(blockedReason)}
          className="min-h-12 flex-1 rounded-xl bg-[#121212] px-5 text-[16px] font-extrabold text-[#f7f2ea] disabled:opacity-40"
        >
          {loading
            ? 'Guardando…'
            : validPrice && !calculating
              ? `Cobrar ${money(total)} y terminar`
              : 'Cobrar y terminar'}
        </button>
      </div>
      {blockedReason && !loading && <p className="mt-2 text-center text-sm text-[#5a534a]">{blockedReason}</p>}
    </form>
  )
}
