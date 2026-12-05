import { useEffect, useState } from 'react'

export default function CompleteAppointmentForm({ appointment, onSubmit, onCancel, loading, error, onCalculate }) {
  const [price, setPrice] = useState('')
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
  const [calculationError, setCalculationError] = useState('')
  const [noCustomerConfirmed, setNoCustomerConfirmed] = useState(false)
  const [submitError, setSubmitError] = useState('')

  useEffect(() => {
    if (!price || Number(price) < 0 || !onCalculate) {
      setCalculation(null)
      setCalculationError('')
      return undefined
    }
    let active = true
    setCalculation(null)
    setCalculationError('')
    onCalculate({
      customerId: appointment.customer_id || appointment.customerId || null,
      staffId: appointment.staff_id || appointment.staffId || null,
      serviceType: appointment.service_type || appointment.type,
      originalPrice: Number(price),
    })
      .then((value) => {
        if (active) setCalculation(value)
      })
      .catch((calcError) => {
        if (active) setCalculationError(calcError.message)
      })
    return () => {
      active = false
    }
  }, [price, appointment, onCalculate])

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!appointment.customer_id && !appointment.customerId && !noCustomerConfirmed) {
      setSubmitError('Confirma que registrarás el servicio sin vincular un cliente.')
      return
    }
    if (onCalculate && !calculation) {
      setSubmitError('Espera a que se calcule el precio antes de completar la atención.')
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
          const updatedCalculation = await onCalculate({
            customerId: appointment.customer_id || appointment.customerId || null,
            staffId: appointment.staff_id || appointment.staffId || null,
            serviceType: appointment.service_type || appointment.type,
            originalPrice: Number(price),
          })
          setCalculation(updatedCalculation)
        } catch (quoteFailure) {
          setCalculationError(quoteFailure.message)
        }
      }
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-[#c9a15c]/30 bg-[#f7f2ea] p-4"
    >
      <p className="font-black text-slate-800">Cerrar atención: {appointment.client || appointment.client_name}</p>
      <p className="mt-1 text-sm text-slate-500">{appointment.type || appointment.service_type}</p>
      <fieldset disabled={loading} className="min-w-0 disabled:opacity-70">
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-bold text-slate-600">
          Precio original
          <input required min="0" type="number" value={price} onChange={(event) => setPrice(event.target.value)} placeholder="Precio cobrado" className="mt-1 w-full rounded-xl bg-white px-3 py-3 font-bold" />
        </label>
        <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)} className="rounded-xl bg-white px-3 py-3 font-bold">
          <option>Efectivo</option>
          <option>Nequi</option>
        </select>
      </div>
      <textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Notas opcionales" className="mt-3 w-full rounded-xl bg-white px-3 py-3" rows="2" />
      {!appointment.customer_id && !appointment.customerId && (
        <label className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <input type="checkbox" checked={noCustomerConfirmed} onChange={(event) => setNoCustomerConfirmed(event.target.checked)} />
          <span>Confirmo que esta venta se registrará sin cliente vinculado y no generará puntos.</span>
        </label>
      )}
      {calculation && (
        <div className="mt-3 rounded-xl bg-white p-3 text-sm">
          <p>Precio original: <strong>${Number(calculation.original_price).toLocaleString('es-CO')}</strong></p>
          <p>Descuento: <strong>{Number(calculation.discount_percentage)}% · ${Number(calculation.discount_amount).toLocaleString('es-CO')}</strong></p>
          <p>Valor a cobrar: <strong>${Number(calculation.final_amount).toLocaleString('es-CO')}</strong></p>
        </div>
      )}
      </fieldset>
      {calculationError && <p role="alert" className="mt-2 text-sm font-bold text-red-700">{calculationError}</p>}
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-700">{error}</p>}
      {submitError && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-700">{submitError}</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={loading} onClick={onCancel} className="rounded-xl bg-white px-3 py-2 text-xs font-black text-slate-500 disabled:opacity-50">Cancelar</button>
        <button disabled={loading || Boolean(onCalculate && !calculation)} className="rounded-xl bg-[#121212] px-3 py-2 text-xs font-black text-[#e4c88a] disabled:opacity-50">{loading ? 'Guardando...' : 'Completar y registrar'}</button>
      </div>
    </form>
  )
}
