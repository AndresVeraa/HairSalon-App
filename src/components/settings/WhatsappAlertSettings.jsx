import { useEffect, useState } from 'react'

const field =
  'mt-1.5 w-full rounded-xl border border-[#121212]/15 bg-white px-4 py-3 text-base text-[#121212] outline-none focus:border-[#8b5e3c]'

// Aviso por WhatsApp a la dueña cada vez que un cliente agenda una cita (CallMeBot, gratis).
export default function WhatsappAlertSettings({ load, save, test }) {
  const [info, setInfo] = useState(null)
  const [phone, setPhone] = useState('3106134407')
  const [apikey, setApikey] = useState('')
  const [state, setState] = useState({})

  useEffect(() => {
    let active = true
    load()
      .then((value) => {
        if (!active) return
        setInfo(value)
        if (value?.phone) setPhone(value.phone.replace(/^\+57/, ''))
      })
      .catch(() => active && setState({ error: 'No se pudo cargar este ajuste.' }))
    return () => {
      active = false
    }
  }, [load])

  const run = async (fn, done) => {
    setState({ busy: true })
    try {
      const result = await fn()
      setState({ done: typeof done === 'function' ? done(result) : done })
    } catch (error) {
      setState({ error: error.message })
    }
  }

  const store = (enabled) =>
    run(
      async () => {
        const value = await save({ phone, apikey, enabled })
        setInfo(value)
        setApikey('')
        return value
      },
      enabled ? 'Guardado. Toca «Enviar prueba» para confirmar que llega.' : 'Avisos por WhatsApp apagados.',
    )

  return (
    <section className="rounded-3xl border border-[#e2d8c8] bg-white p-5 text-left">
      <h2 className="font-sans text-lg font-extrabold">Avisos de citas por WhatsApp</h2>
      <p className="mt-1 text-[15px] leading-relaxed text-[#3f3a33]">
        Cada vez que un cliente agenda, llega un mensaje con el nombre, el servicio, la hora y si quedó confirmada.
        {info && (
          <b className={info.enabled && info.has_key ? ' text-[#3d7a1e]' : ' text-[#8b5e3c]'}>
            {' '}
            {info.enabled && info.has_key ? 'Activo.' : 'Todavía no está activo.'}
          </b>
        )}
      </p>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm leading-snug text-[#3f3a33]">
        <li>
          En el celular que recibirá los avisos, abre <b>callmebot.com</b> › WhatsApp y guarda el número del bot como
          contacto.
        </li>
        <li>
          Envíale por WhatsApp este mensaje exacto: <b>I allow callmebot to send me messages</b>
        </li>
        <li>El bot responde con una llave (APIKEY). Pégala abajo y toca «Guardar».</li>
      </ol>
      <label className="mt-4 block text-sm font-bold">
        Celular que recibe los avisos
        <input
          inputMode="tel"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          className={field}
          placeholder="3106134407"
        />
      </label>
      <label className="mt-3 block text-sm font-bold">
        Llave del bot{' '}
        {info?.has_key && (
          <span className="font-normal text-[#5a534a]">(ya guardada; déjalo vacío para no cambiarla)</span>
        )}
        <input
          type="password"
          autoComplete="off"
          value={apikey}
          onChange={(event) => setApikey(event.target.value)}
          className={field}
          placeholder="La llave que te mandó el bot"
        />
      </label>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={state.busy}
          onClick={() => store(true)}
          className="min-h-12 flex-1 rounded-xl bg-[#121212] px-4 text-[15px] font-extrabold text-[#f7f2ea] disabled:opacity-50"
        >
          Guardar
        </button>
        <button
          type="button"
          disabled={state.busy || !info?.has_key}
          onClick={() =>
            run(test, (sent) =>
              sent
                ? 'Prueba enviada. Debe llegar al WhatsApp en menos de un minuto.'
                : 'No se pudo enviar. Revisa la llave.',
            )
          }
          className="min-h-12 flex-1 rounded-xl border-2 border-[#121212]/20 px-4 text-[15px] font-extrabold disabled:opacity-50"
        >
          Enviar prueba
        </button>
        {info?.enabled && (
          <button
            type="button"
            disabled={state.busy}
            onClick={() => store(false)}
            className="min-h-12 rounded-xl px-4 text-sm font-bold text-[#8b5e3c] underline"
          >
            Apagar
          </button>
        )}
      </div>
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
