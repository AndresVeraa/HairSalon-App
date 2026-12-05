import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ArrowLeft, CalendarCheck, Gift, Mail, Nfc, QrCode, ScanLine, Scissors } from 'lucide-react'
import { createCustomerToken } from '../../utils/customerTokens'
import { maskCardToken, parseCardScan } from '../../utils/cardLinks'
import { requestPasswordReset, signUpStaff } from '../../services/authService'
import GoldDust from '../effects/GoldDust'
import BrandMark from '../brand/BrandMark'
import Onboarding from './Onboarding'
import { tourDone } from '../../utils/tour'

const QrScanner = lazy(() => import('../loyalty/QrScanner'))

const nfcSupported = () => typeof window !== 'undefined' && 'NDEFReader' in window

function LoyaltyCard({ cardToken }) {
  return (
    <div className="access-card" aria-hidden="true">
      <div className="access-card__scan" />
      <div className="flex items-start justify-between">
        <span className="flex items-center gap-2.5">
          <BrandMark size={40} />
          <span className="font-['Playfair_Display'] text-[1.6rem] italic leading-none text-[#e4c88a]">Hair Style</span>
        </span>
        <Nfc size={26} strokeWidth={1.6} className="text-[#c9a15c]" />
      </div>
      <div className="flex items-end justify-between">
        <div>
          <p className="text-[11px] tracking-wide text-[#a59e92]">Salón y barbería</p>
          <p className="mt-1 font-semibold tracking-[0.2em] text-[#f7f2ea]">
            {cardToken ? maskCardToken(cardToken) : '•••• ••••'}
          </p>
        </div>
        <QrCode size={40} strokeWidth={1.3} className="text-[#e4c88a]" />
      </div>
    </div>
  )
}

const field =
  'mt-1.5 w-full rounded-xl border border-[#d9cdb8] bg-white px-4 py-3.5 text-base text-[#121212] outline-none transition focus:border-[#8b5e3c] focus:ring-2 focus:ring-[#c9a15c]/40'
const primaryButton =
  'flex w-full items-center justify-center gap-3 rounded-2xl bg-[#121212] px-5 py-4 text-base font-semibold text-[#f7f2ea] transition hover:bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8b5e3c] disabled:opacity-50'
const secondaryButton =
  'flex w-full items-center justify-center gap-3 rounded-2xl border border-[#121212]/15 bg-white px-5 py-4 text-base font-semibold text-[#121212] transition hover:border-[#121212]/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8b5e3c] disabled:opacity-50'
const textButton =
  'rounded-lg px-1 py-2 text-left text-[15px] font-semibold text-[#8b5e3c] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#8b5e3c]'

export default function LoginView({
  onSubmit,
  onRequestMagicLink,
  error,
  clientError,
  loading,
  enrollmentMode = false,
  adminOnly = false,
  initialCardToken = '',
  checkinMode = false,
  onCheckinScanned,
}) {
  const initialStep = adminOnly ? 'staff' : initialCardToken ? 'card' : enrollmentMode ? 'create' : 'start'
  const [step, setStep] = useState(initialStep)
  const [showTour, setShowTour] = useState(
    () => !adminOnly && !initialCardToken && !enrollmentMode && !checkinMode && !tourDone(),
  )
  const [cardToken, setCardToken] = useState(initialCardToken)
  const [newCardToken] = useState(() => createCustomerToken())
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [alias, setAlias] = useState('')
  const [password, setPassword] = useState('')
  // Entrada: el polvo dorado escribe "Hair Style" y luego rodea la tarjeta como un sello.
  const [dustShape, setDustShape] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'ring' : 'word',
  )
  useEffect(() => {
    if (dustShape !== 'word') return undefined
    const timer = window.setTimeout(() => setDustShape('ring'), 2600)
    return () => window.clearTimeout(timer)
  }, [dustShape])
  const secretTaps = useRef({ count: 0, last: 0 })
  const handleSecretTap = () => {
    const now = Date.now()
    const taps = secretTaps.current
    taps.count = now - taps.last < 1500 ? taps.count + 1 : 1
    taps.last = now
    if (taps.count >= 4) {
      taps.count = 0
      goTo('staff')
    }
  }
  const [resetState, setResetState] = useState({ status: 'idle', message: '' })
  const [teamState, setTeamState] = useState({ status: 'idle', message: '' })
  const [password2, setPassword2] = useState('')
  const [notice, setNotice] = useState('')
  const [sending, setSending] = useState(false)
  const [sentTo, setSentTo] = useState('')
  const [lastRequest, setLastRequest] = useState(null)
  const [nfcReading, setNfcReading] = useState(false)
  const nfcReaderRef = useRef(null)
  const headingRef = useRef(null)

  useEffect(() => {
    headingRef.current?.focus()
  }, [step])

  useEffect(() => () => nfcReaderRef.current?.abort?.(), [])

  const goTo = (nextStep) => {
    setNotice('')
    stopNfc()
    setStep(nextStep)
  }

  const stopNfc = () => {
    nfcReaderRef.current?.abort?.()
    nfcReaderRef.current = null
    setNfcReading(false)
  }

  const handleScan = (raw) => {
    const result = parseCardScan(raw)
    if (result.type === 'card') {
      setCardToken(result.token)
      goTo('card')
    } else if (result.type === 'checkin') {
      onCheckinScanned?.({ code: result.code, source: result.source, savedAt: Date.now() })
      goTo('start')
    } else if (result.type === 'enroll') {
      goTo('create')
    } else {
      setNotice(result.reason)
      setStep('start')
    }
  }

  const readNfc = async () => {
    if (nfcReading) {
      stopNfc()
      return
    }
    setNotice('')
    try {
      const controller = new AbortController()
      const reader = new window.NDEFReader()
      nfcReaderRef.current = controller
      await reader.scan({ signal: controller.signal })
      setNfcReading(true)
      reader.onreading = ({ message }) => {
        const record = message.records.find((item) => item.recordType === 'url' || item.recordType === 'text')
        if (!record) {
          setNotice('Esta etiqueta no tiene una tarjeta Hair Style.')
          return
        }
        const value = new TextDecoder(record.encoding || 'utf-8').decode(record.data)
        stopNfc()
        handleScan(value)
      }
      reader.onreadingerror = () => setNotice('No pudimos leer la tarjeta. Acércala de nuevo o escanea el QR.')
    } catch (nfcError) {
      stopNfc()
      setNotice(
        nfcError.name === 'NotAllowedError'
          ? 'Permite el acceso a NFC para leer tu tarjeta, o escanea el QR.'
          : 'No pudimos activar NFC en este teléfono. Escanea el QR de tu tarjeta.',
      )
    }
  }

  const sendLink = async (request) => {
    setSending(true)
    setNotice('')
    try {
      await onRequestMagicLink(request)
      setLastRequest(request)
      setSentTo(request.email)
      setStep('sent')
    } catch {
      // App muestra el motivo en clientError.
    } finally {
      setSending(false)
    }
  }

  const back = (target = 'start') => (
    <button
      type="button"
      onClick={() => goTo(target)}
      className="mb-6 flex items-center gap-2 text-sm font-semibold text-[#5a534a] hover:text-[#121212]"
    >
      <ArrowLeft size={18} /> Volver
    </button>
  )

  const heading = (text) => (
    <h2
      ref={headingRef}
      tabIndex={-1}
      className="font-['Playfair_Display'] text-[2rem] leading-tight text-[#121212] outline-none"
    >
      {text}
    </h2>
  )

  const clientProblem = clientError && step !== 'staff' && (
    <p role="alert" className="mt-4 rounded-xl bg-[#fbeae6] px-4 py-3 text-sm font-medium text-[#8a2a1b]">
      {clientError}
    </p>
  )

  const noticeBox = notice && (
    <p role="status" className="mt-4 rounded-xl bg-[#f3ead9] px-4 py-3 text-sm font-medium text-[#5a3a20]">
      {notice}
    </p>
  )

  let panel
  if (step === 'start' && checkinMode) {
    panel = (
      <>
        {heading('Registra tu visita')}
        <p className="mt-2 text-[15px] leading-relaxed text-[#5a534a]">
          Entra a tu Wallet y la visita de hoy quedará registrada. Si es tu primera vez, crea tu tarjeta en un minuto.
        </p>
        <div className="mt-7 space-y-3">
          <button type="button" className={primaryButton} onClick={() => goTo('email')}>
            <Mail size={20} /> Ya tengo Wallet: entrar
          </button>
          <button type="button" className={secondaryButton} onClick={() => goTo('create')}>
            Crear mi Wallet
          </button>
        </div>
        {noticeBox}
      </>
    )
  } else if (step === 'start') {
    panel = (
      <>
        {heading('Tu Wallet de Hair Style')}
        <p className="mt-2 text-[15px] leading-relaxed text-[#5a534a]">
          Es tu tarjeta de cliente en el celular. <strong className="text-[#121212]">La creas una sola vez</strong> con
          tu correo y ahí se guardan los sellos y puntos que ganas en cada servicio, para cambiarlos por premios.
        </p>
        <ul className="mt-4 grid grid-cols-3 gap-2 text-center text-[11px] font-bold leading-tight text-[#5a534a]">
          <li className="rounded-2xl bg-white px-2 py-3">
            <Scissors size={18} className="mx-auto mb-1 text-[#8b5e3c]" aria-hidden="true" />4 sellos y el 5.º corte a
            mitad
          </li>
          <li className="rounded-2xl bg-white px-2 py-3">
            <Gift size={18} className="mx-auto mb-1 text-[#8b5e3c]" aria-hidden="true" />
            Puntos por premios
          </li>
          <li className="rounded-2xl bg-white px-2 py-3">
            <CalendarCheck size={18} className="mx-auto mb-1 text-[#8b5e3c]" aria-hidden="true" />
            Citas desde el celular
          </li>
        </ul>
        <div className="mt-6 space-y-3">
          <button type="button" className={primaryButton} onClick={() => goTo('create')}>
            Crear mi Wallet
          </button>
          <button type="button" className={secondaryButton} onClick={() => goTo('email')}>
            <Mail size={20} /> Ya tengo Wallet: entrar con mi correo
          </button>
        </div>
        {noticeBox}
        <div className="mt-5 flex flex-col gap-1 border-t border-[#121212]/10 pt-4">
          <button type="button" className={textButton} onClick={() => goTo('scan')}>
            <ScanLine size={16} className="mr-1.5 inline" aria-hidden="true" />
            Me dieron una tarjeta en el salón: escanearla
          </button>
          {nfcSupported() && (
            <button type="button" className={textButton} onClick={readNfc}>
              <Nfc size={16} className="mr-1.5 inline" aria-hidden="true" />
              {nfcReading ? 'Acerca la tarjeta al teléfono…' : 'Tengo tarjeta NFC: acercarla'}
            </button>
          )}
          <button type="button" className={textButton} onClick={() => setShowTour(true)}>
            ¿Cómo funciona? Ver el recorrido
          </button>
        </div>
      </>
    )
  } else if (step === 'scan') {
    panel = (
      <>
        {back()}
        {heading('Escanea tu tarjeta')}
        <p className="mt-2 text-[15px] leading-relaxed text-[#5a534a]">
          Apunta la cámara al QR de la tarjeta que te dieron en el salón. Así la conectamos con tu Wallet: solo se hace
          una vez en este celular.
        </p>
        <div className="mt-5 overflow-hidden rounded-2xl border border-[#121212]/10 bg-white p-2">
          <Suspense fallback={<p className="p-4 text-sm text-[#5a534a]">Abriendo la cámara…</p>}>
            <QrScanner onScan={handleScan} onError={() => {}} />
          </Suspense>
        </div>
        <p className="mt-4 text-sm text-[#5a534a]">
          Si la cámara no abre, revisa que el navegador tenga permiso para usarla.
        </p>
      </>
    )
  } else if (step === 'card') {
    panel = (
      <>
        {back()}
        {heading('Activemos tu Wallet')}
        <p className="mt-2 text-[15px] leading-relaxed text-[#5a534a]">
          Reconocimos tu tarjeta {maskCardToken(cardToken)}. Escribe el correo que diste en el salón: te llega un enlace
          y, al abrirlo, tu Wallet queda activa en este celular con tus sellos y puntos.{' '}
          <strong className="text-[#121212]">Solo se hace una vez.</strong>
        </p>
        <form
          className="mt-6"
          onSubmit={(event) => {
            event.preventDefault()
            sendLink({ mode: 'card', token: cardToken, email })
          }}
        >
          <label className="block text-sm font-semibold text-[#121212]">
            Correo
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={field}
            />
          </label>
          <button type="submit" disabled={sending || loading} className={`${primaryButton} mt-5`}>
            <Mail size={20} /> {sending ? 'Enviando…' : 'Enviarme el enlace'}
          </button>
        </form>
        {clientProblem}
      </>
    )
  } else if (step === 'email') {
    panel = (
      <>
        {back()}
        {heading('Entrar con mi correo')}
        <p className="mt-2 text-[15px] text-[#5a534a]">Te enviaremos un enlace de acceso. No necesitas contraseña.</p>
        <form
          className="mt-6"
          onSubmit={(event) => {
            event.preventDefault()
            sendLink({ mode: 'email', email })
          }}
        >
          <label className="block text-sm font-semibold text-[#121212]">
            Correo
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={field}
            />
          </label>
          <button type="submit" disabled={sending || loading} className={`${primaryButton} mt-5`}>
            <Mail size={20} /> {sending ? 'Enviando…' : 'Enviarme el enlace'}
          </button>
        </form>
        {clientProblem}
      </>
    )
  } else if (step === 'create') {
    panel = (
      <>
        {back()}
        {heading('Crea tu Wallet')}
        <p className="mt-2 text-[15px] text-[#5a534a]">
          Solo la creas una vez. Ganas sellos y puntos en cada servicio, pides tus citas desde el celular y empiezas con
          10 puntos de bienvenida.
        </p>
        <form
          className="mt-6 space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            sendLink({ mode: 'create', token: newCardToken, name, email, phone, alias })
          }}
        >
          <label className="block text-sm font-semibold text-[#121212]">
            Nombre
            <input
              required
              minLength={2}
              autoComplete="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={field}
            />
          </label>
          <label className="block text-sm font-semibold text-[#121212]">
            Celular (WhatsApp)
            <input
              type="tel"
              inputMode="tel"
              required
              autoComplete="tel"
              pattern="[0-9 +()-]{7,20}"
              placeholder="300 123 4567"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              className={field}
            />
          </label>
          <label className="block text-sm font-semibold text-[#121212]">
            ¿Cómo te dicen en el salón? <span className="font-normal text-[#5a534a]">(opcional)</span>
            <input
              maxLength={20}
              placeholder="Ej.: Pipe, La Mona, Profe"
              value={alias}
              onChange={(event) => setAlias(event.target.value)}
              className={field}
            />
            <span className="mt-1 block text-xs font-normal text-[#5a534a]">
              Tu alias va en tu tarjeta y así te saludamos. Nadie más puede usarlo.
            </span>
          </label>
          <label className="block text-sm font-semibold text-[#121212]">
            Correo
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={field}
            />
          </label>
          <button type="submit" disabled={sending || loading} className={primaryButton}>
            {sending ? 'Creando…' : 'Crear mi Wallet'}
          </button>
        </form>
        {clientProblem}
      </>
    )
  } else if (step === 'sent') {
    panel = (
      <>
        {heading('Revisa tu correo')}
        <p className="mt-3 text-[15px] leading-relaxed text-[#5a534a]">
          Enviamos un enlace a <strong className="text-[#121212]">{sentTo}</strong>. Ábrelo{' '}
          <strong className="text-[#121212]">en este mismo celular</strong>: te lleva directo a tu Wallet y queda
          guardada, no tendrás que repetir esto. Puede tardar un par de minutos; revisa también la carpeta de spam.
        </p>
        <div className="mt-6 space-y-3">
          <button type="button" disabled={sending} className={secondaryButton} onClick={() => sendLink(lastRequest)}>
            {sending ? 'Reenviando…' : 'Reenviar el enlace'}
          </button>
          <button type="button" className={textButton} onClick={() => goTo(lastRequest?.mode || 'start')}>
            Usar otro correo
          </button>
        </div>
        {clientProblem}
      </>
    )
  } else if (step === 'team') {
    panel = (
      <>
        {back('staff')}
        {heading('Crear mi cuenta del equipo')}
        <p className="mt-2 text-[15px] leading-relaxed text-[#5a534a]">
          Para barberos y estilistas. Con tu cuenta ves tu agenda, registras tus servicios y llevas tus cuentas. Luz
          Marina la activa desde Ajustes › Equipo.
        </p>
        {teamState.status === 'sent' ? (
          <p role="status" className="mt-6 rounded-xl bg-[#eef3e6] px-4 py-3 text-sm font-medium text-[#3d5a1e]">
            {teamState.message}
          </p>
        ) : (
          <form
            className="mt-6 space-y-4"
            onSubmit={async (event) => {
              event.preventDefault()
              if (password.length < 8) {
                setTeamState({ status: 'error', message: 'La contraseña debe tener al menos 8 caracteres.' })
                return
              }
              if (password !== password2) {
                setTeamState({ status: 'error', message: 'Las contraseñas no coinciden.' })
                return
              }
              setTeamState({ status: 'sending', message: '' })
              try {
                await signUpStaff({ name, email, password })
                setTeamState({
                  status: 'sent',
                  message: `Listo, ${name.trim() || 'tu cuenta'} quedó creada. 1) Abre el correo que te enviamos a ${email.trim()} y confírmalo. 2) Dile a Luz Marina que te active en Ajustes › Equipo con ese correo. Después entras aquí con tu correo y contraseña.`,
                })
              } catch (teamError) {
                setTeamState({
                  status: 'error',
                  message: /registered|already/i.test(teamError.message)
                    ? 'Ese correo ya tiene una cuenta. Entra con él o usa “¿Olvidaste tu contraseña?”.'
                    : teamError.message,
                })
              }
            }}
          >
            <label className="block text-sm font-semibold text-[#121212]">
              Tu nombre
              <input required value={name} onChange={(event) => setName(event.target.value)} className={field} />
            </label>
            <label className="block text-sm font-semibold text-[#121212]">
              Correo
              <input
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className={field}
              />
            </label>
            <label className="block text-sm font-semibold text-[#121212]">
              Contraseña (mínimo 8)
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className={field}
              />
            </label>
            <label className="block text-sm font-semibold text-[#121212]">
              Repite la contraseña
              <input
                type="password"
                required
                autoComplete="new-password"
                value={password2}
                onChange={(event) => setPassword2(event.target.value)}
                className={field}
              />
            </label>
            <button type="submit" disabled={teamState.status === 'sending'} className={primaryButton}>
              {teamState.status === 'sending' ? 'Creando…' : 'Crear mi cuenta'}
            </button>
            {teamState.status === 'error' && (
              <p role="alert" className="rounded-xl bg-[#fbeae6] px-4 py-3 text-sm font-medium text-[#8a2a1b]">
                {teamState.message}
              </p>
            )}
          </form>
        )}
      </>
    )
  } else {
    panel = (
      <>
        {!adminOnly && back()}
        {heading('Acceso del equipo')}
        <p className="mt-2 text-[15px] text-[#5a534a]">Para la dueña, barberos y estilistas de Hair Style.</p>
        <form
          className="mt-6 space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            onSubmit({ email, password })
          }}
        >
          <label className="block text-sm font-semibold text-[#121212]">
            Correo
            <input
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={field}
            />
          </label>
          <label className="block text-sm font-semibold text-[#121212]">
            Contraseña
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={field}
            />
          </label>
          <button type="submit" disabled={loading} className={primaryButton}>
            {loading ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
        <button
          type="button"
          className={`${textButton} mt-3`}
          disabled={resetState.status === 'sending'}
          onClick={async () => {
            if (!email.includes('@')) {
              setResetState({ status: 'error', message: 'Escribe tu correo arriba y vuelve a tocar aquí.' })
              return
            }
            setResetState({ status: 'sending', message: '' })
            try {
              await requestPasswordReset(email)
              setResetState({
                status: 'sent',
                message: `Te enviamos un enlace a ${email.trim()} para crear una contraseña nueva.`,
              })
            } catch (resetError) {
              setResetState({
                status: 'error',
                message: resetError.message || 'No se pudo enviar el correo. Intenta de nuevo.',
              })
            }
          }}
        >
          {resetState.status === 'sending' ? 'Enviando…' : '¿Olvidaste tu contraseña?'}
        </button>
        <button type="button" className={`${textButton} block`} onClick={() => goTo('team')}>
          Soy nuevo en el equipo: crear mi cuenta
        </button>
        {resetState.message && (
          <p
            role="status"
            className={`mt-2 rounded-xl px-4 py-3 text-sm font-medium ${resetState.status === 'sent' ? 'bg-[#eef3e6] text-[#3d5a1e]' : 'bg-[#fbeae6] text-[#8a2a1b]'}`}
          >
            {resetState.message}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-[#fbeae6] px-4 py-3 text-sm font-medium text-[#8a2a1b]">
            {error}
          </p>
        )}
      </>
    )
  }

  return (
    <main className="access-screen">
      {showTour && (
        <Onboarding
          onClose={() => setShowTour(false)}
          onCreate={() => {
            setShowTour(false)
            goTo('create')
          }}
          onLogin={() => {
            setShowTour(false)
            goTo('email')
          }}
        />
      )}
      <section className="access-hero relative overflow-hidden">
        <GoldDust shape={dustShape} />
        <div
          onClick={handleSecretTap}
          className={`relative z-10 ${dustShape === 'word' ? 'access-card--waiting' : 'access-card--enter'}`}
        >
          <LoyaltyCard cardToken={step === 'card' ? cardToken : ''} />
        </div>
      </section>
      <section className="access-sheet">
        <div className="rise-in mx-auto w-full max-w-sm">{panel}</div>
      </section>
    </main>
  )
}
