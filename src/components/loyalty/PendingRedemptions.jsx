import { useCallback, useEffect, useState } from 'react'
import { listPendingRedemptions, resolveRedemption } from '../../services/loyaltyService'

// Canjes por entregar. Los de descuento se aplican solos en el siguiente corte;
// el resto (productos, cejas, lavado) los entrega el salón aquí.
export default function PendingRedemptions() {
  const [items, setItems] = useState([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      setItems(await listPendingRedemptions())
      setError('')
    } catch (loadError) {
      setError(loadError.message)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const act = async (id, action) => {
    setBusy(id)
    try {
      await resolveRedemption(id, action)
      await load()
    } catch (actError) {
      setError(actError.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <section className="rounded-[2rem] bg-white p-6 text-left shadow-sm">
      <h3 className="text-xl font-black">Canjes por entregar</h3>
      <p className="mt-1 text-sm text-slate-500">
        El 5% en el corte se aplica solo al cobrar. Aquí entregas productos y servicios; cancelar devuelve los puntos.
      </p>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}
      {!items.length ? (
        <p className="mt-4 text-sm font-bold text-slate-400">No hay canjes pendientes.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#f7f2ea] p-4">
              <div>
                <p className="font-black">{item.customers?.name || 'Cliente'} · {item.rewards?.name}</p>
                <p className="text-xs text-slate-500">
                  {item.points_cost} pts · {new Date(item.created_at).toLocaleDateString('es-CO')}
                  {item.rewards?.discount_percentage > 0 ? ' · se aplica en su próximo corte' : ''}
                </p>
              </div>
              <div className="flex gap-2">
                {!(item.rewards?.discount_percentage > 0) && (
                  <button type="button" disabled={busy === item.id} onClick={() => act(item.id, 'entregar')} className="min-h-11 rounded-xl bg-[#121212] px-4 text-sm font-black text-[#e4c88a] disabled:opacity-50">
                    Entregado
                  </button>
                )}
                <button type="button" disabled={busy === item.id} onClick={() => act(item.id, 'cancelar')} className="min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-black text-slate-600 disabled:opacity-50">
                  Cancelar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
