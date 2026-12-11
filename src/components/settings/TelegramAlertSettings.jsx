import { useEffect, useState } from 'react'

const field =
  'mt-1.5 w-full rounded-xl border border-[#121212]/15 bg-white px-4 py-3 text-base text-[#121212] outline-none focus:border-[#8b5e3c]'
const primary =
  'min-h-12 flex-1 rounded-xl bg-[#121212] px-4 text-[15px] font-extrabold text-[#f7f2ea] disabled:opacity-50'
const secondary =
  'min-h-12 flex-1 rounded-xl border-2 border-[#121212]/20 px-4 text-[15px] font-extrabold disabled:opacity-50'

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const LINK_MESSAGES = {
  no_message: 'Todavía no veo el «Iniciar». Abre el bot en Telegram, toca «Iniciar» y vuelve a tocar «Conectar».',
  bad_token: 'Telegram no reconoce ese token. Cópialo otra vez completo desde @BotFather.',
  waiting: 'Telegram está tardando en responder. Toca «Conectar» otra vez en un momento.',
  error: 'No se pudo conectar. Toca «Conectar» otra vez.',
}

// Aviso a la dueña por Telegram cada vez que un cliente agenda una cita.
export default function TelegramAlertSettings({ api }) {
  const { load } = api
  const [info, setInfo] = useState(null)
  const [token, setToken] = useState('')
  const [state, setState] = useState({})

  useEffect(() => {
    let active = true
    load()
      .then((value) => active && setInfo(value))
      .catch(() => active && setState({ error: 'No se pudo cargar este ajuste.' }))
    return () => {
      active = false
    }
  }, [load])

  const run = async (fn) => {
    setState({ busy: true })
    try {
      setState({ done: await fn() })
    } catch (error) {
      setState({ error: error.message })
    }
  }

  const saveToken = () =>
    run(async () => {
      setInfo(await api.saveToken(token))
      setToken('')
      return 'Token guardado. Ahora sigue el paso 3.'
    })

  // pg_net hace la consulta a Telegram al terminar la primera llamada; la respuesta llega en 1–3 s.
  const connect = () =>
    run(async () => {
      await api.linkStart()
      let result = { status: 'waiting' }
      for (let attempt = 0; attempt < 5 && result.status === 'waiting'; attempt += 1) {
        await wait(1500)
        result = await api.linkFinish()
      }
      if (result.status !== 'linked') throw new Error(LINK_MESSAGES[result.status] || LINK_MESSAGES.error)
      setInfo(await api.load())
      return `¡Conectado${result.chat_name ? ` con ${result.chat_name}` : ''}! Toca «Enviar prueba».`
    })

  const active = info?.enabled && info?.linked

  return (
    <section className="rounded-3xl border border-[#e2d8c8] bg-white p-5 text-left">
      <h2 className="font-sans text-lg font-extrabold">Avisos de citas por Telegram</h2>
      <p className="mt-1 text-[15px] leading-relaxed text-[#3f3a33]">
        Cada vez que un cliente agenda, llega un mensaje con el nombre, el servicio, la hora y si quedó confirmada.
        {info && (
          <b className={active ? ' text-[#3d7a1e]' : ' text-[#8b5e3c]'}>
            {' '}
            {active
              ? `Activo${info.chat_name ? `: le llegan a ${info.chat_name}` : ''}.`
              : info.linked
                ? 'Apagado.'
                : 'Todavía no está activo.'}
          </b>
        )}
      </p>

      {!info?.linked && (
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm leading-snug text-[#3f3a33]">
          <li>
            En Telegram busca <b>@BotFather</b>, toca «Iniciar» y escríbele <b>/newbot</b>. Ponle un nombre (por ejemplo{' '}
            <b>Avisos Hair Style</b>) y un usuario que termine en <b>bot</b>.
          </li>
          <li>
            BotFather te responde con un <b>token</b> largo (números, dos puntos y letras). Cópialo, pégalo abajo y toca
            «Guardar token».
          </li>
          <li>
            En el celular que recibirá los avisos, abre el enlace del bot (t.me/…) que te dio BotFather y toca{' '}
            <b>«Iniciar»</b>.
          </li>
          <li>
            Vuelve aquí y toca <b>«Conectar»</b>.
          </li>
        </ol>
      )}

      {!info?.linked && (
        <>
          <label className="mt-4 block text-sm font-bold">
            Token del bot {info?.has_token && <span className="font-normal text-[#5a534a]">(ya guardado)</span>}
            <input
              type="password"
              autoComplete="off"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              className={field}
              placeholder="123456789:AA…"
            />
          </label>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" disabled={state.busy || !token.trim()} onClick={saveToken} className={secondary}>
              Guardar token
            </button>
            <button type="button" disabled={state.busy || !info?.has_token} onClick={connect} className={primary}>
              {state.busy ? 'Conectando…' : 'Conectar'}
            </button>
          </div>
        </>
      )}

      {info?.linked && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={state.busy}
            onClick={() =>
              run(async () =>
                (await api.test())
                  ? 'Prueba enviada. Debe llegar a Telegram en unos segundos.'
                  : 'No se pudo enviar. Revisa la conexión.',
              )
            }
            className={primary}
          >
            Enviar prueba
          </button>
          <button
            type="button"
            disabled={state.busy}
            onClick={() =>
              run(async () => {
                setInfo(await api.setEnabled(!info.enabled))
                return info.enabled ? 'Avisos apagados.' : 'Avisos encendidos.'
              })
            }
            className={secondary}
          >
            {info.enabled ? 'Apagar avisos' : 'Encender avisos'}
          </button>
          <button
            type="button"
            disabled={state.busy}
            onClick={() => setInfo({ ...info, linked: false })}
            className="min-h-12 rounded-xl px-4 text-sm font-bold text-[#8b5e3c] underline"
          >
            Cambiar bot o celular
          </button>
        </div>
      )}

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
