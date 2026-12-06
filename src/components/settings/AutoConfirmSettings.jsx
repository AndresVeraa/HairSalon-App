import { useEffect, useState } from 'react'

// Ajuste de la dueña: confirmar citas automáticamente según la reputación del cliente.
export default function AutoConfirmSettings({ loadRules, onToggle }) {
  const [rules, setRules] = useState(null)
  const [state, setState] = useState({})

  useEffect(() => {
    let active = true
    loadRules()
      .then((value) => active && setRules(value))
      .catch(() => active && setState({ error: 'No se pudo cargar este ajuste.' }))
    return () => {
      active = false
    }
  }, [loadRules])

  const on = rules?.auto_confirm ?? true
  const toggle = async () => {
    setState({ busy: true })
    try {
      setRules(await onToggle(!on))
      setState({
        done: !on
          ? 'Listo: las citas de clientes cumplidos se confirman solas.'
          : 'Listo: ahora todas las citas las confirma alguien del salón.',
      })
    } catch (error) {
      setState({ error: error.message })
    }
  }

  return (
    <section className="rounded-3xl border border-[#e2d8c8] bg-white p-5 text-left">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-sans text-lg font-extrabold">Confirmar citas automáticamente</h2>
          <p className="mt-1 text-[15px] leading-relaxed text-[#3f3a33]">
            Así nadie tiene que estar pendiente del celular mientras atiende.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Confirmar citas automáticamente"
          disabled={!rules || state.busy}
          onClick={toggle}
          className={`relative h-9 w-16 shrink-0 rounded-full transition ${on ? 'bg-[#3d7a1e]' : 'bg-[#cbbfa9]'} disabled:opacity-50`}
        >
          <span
            className={`absolute top-1 h-7 w-7 rounded-full bg-white shadow transition-all ${on ? 'left-8' : 'left-1'}`}
          />
        </button>
      </div>
      <ul className="mt-4 space-y-2 text-[15px] leading-snug text-[#3f3a33]">
        <li>
          🟢 <b>Clientes cumplidos</b> (ya vinieron 2 veces, llegaron a tiempo y no cancelaron tarde): su cita se
          confirma sola.
        </li>
        <li>
          🟡 <b>Clientes nuevos</b>: queda por confirmar. Si nadie responde en {rules?.silence_minutes ?? 30} minutos,
          se confirma sola.
        </li>
        <li>
          🔴 <b>Clientes que faltaron o llegan tarde</b>: siempre la confirma alguien del salón.
        </li>
        <li>
          ⏱️ Se cuenta «a tiempo» si llega hasta {rules?.on_time_minutes ?? 20} minutos después de la hora. Cancelar con
          menos de {rules?.late_cancel_hours ?? 3} horas cuenta como cancelación tarde.
        </li>
      </ul>
      {(state.done || state.error) && (
        <p
          role={state.error ? 'alert' : 'status'}
          className={`mt-3 rounded-xl px-4 py-3 text-sm font-bold ${state.error ? 'bg-[#fbeae6] text-[#8a2a1b]' : 'bg-[#eef3e6] text-[#3d5a1e]'}`}
        >
          {state.error || state.done}
        </p>
      )}
    </section>
  )
}
