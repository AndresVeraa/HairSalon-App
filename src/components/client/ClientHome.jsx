import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  CalendarDays,
  Check,
  Flame,
  Gift,
  HelpCircle,
  History,
  Nfc,
  Palette,
  RotateCw,
  ScanLine,
  X,
} from 'lucide-react'
import QRCode from 'qrcode'
import { buildCardUrl } from '../../utils/cardLinks'
import { CARD_FINISHES, finishStyle, getFinish, flameLevel, getCutStreak } from '../../utils/cardStyle'
import GoldFlame from '../effects/GoldFlame'
import BrandMark from '../brand/BrandMark'
import WelcomeWallet from './WelcomeWallet'
import ClientGuide from './ClientGuide'
import { clientGuideDone, welcomeSeen } from '../../utils/tour'
import { parseCardScan } from '../../utils/cardLinks'
import GoldDust from '../effects/GoldDust'
import CardPin from './CardPin'
import CardDecorator from './CardDecorator'
import { normalizePins, PIN_SLOTS } from '../../utils/cardPins'

const QrScanner = lazy(() => import('../loyalty/QrScanner'))
const nfcSupported = () => typeof window !== 'undefined' && 'NDEFReader' in window

const TABS = [
  { id: 'tarjeta', label: 'Tarjeta', Icon: ScanLine },
  { id: 'agendar', label: 'Agendar', Icon: CalendarDays },
  { id: 'premios', label: 'Premios', Icon: Gift },
  { id: 'historial', label: 'Historial', Icon: History },
]

const money = (value) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(value || 0)
const shortDate = (value) => new Date(value).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })

// "marzo 2026" y "hace 9 meses" para el reverso de la tarjeta.
function memberSince(value, now = new Date()) {
  const start = new Date(value)
  const months =
    (now.getFullYear() - start.getFullYear()) * 12 +
    now.getMonth() -
    start.getMonth() -
    (now.getDate() < start.getDate() ? 1 : 0)
  const days = Math.max(0, Math.floor((now - start) / 86400000))
  const years = Math.floor(months / 12)
  const rest = months % 12
  const ago =
    months < 1
      ? days <= 1
        ? 'se unió hoy'
        : `hace ${days} días`
      : years < 1
        ? `hace ${months} mes${months === 1 ? '' : 'es'}`
        : `hace ${years} año${years === 1 ? '' : 's'}${rest ? ` y ${rest} mes${rest === 1 ? '' : 'es'}` : ''}`
  return { label: start.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' }).replace(' de ', ' '), ago }
}

function Stamps({ count, size = 40 }) {
  return (
    <div className="flex items-center gap-2.5" aria-label={`${count} de 4 sellos`}>
      {[0, 1, 2, 3].map((index) => (
        <span
          key={index}
          style={{ width: size, height: size }}
          className={`grid place-items-center rounded-full ${index < count ? 'bg-[var(--card-accent)] text-[var(--card-ink)]' : 'client-card__slot border-[1.5px] border-dashed'}`}
        >
          {index < count && <Check size={size * 0.45} strokeWidth={3} aria-hidden="true" />}
        </span>
      ))}
      <span
        style={{ width: size, height: size }}
        className="grid place-items-center rounded-full border-[1.5px] border-[var(--card-accent)] text-[11px] font-extrabold text-[var(--card-accent)]"
      >
        50%
      </span>
    </div>
  )
}

// Pantalla de inicio del cliente: tarjeta flotante con sellos, escaneo del
// NFC/QR del local y acceso a agendar, premios, citas e historial.
export default function ClientHome({
  customer,
  visits = [],
  history = [],
  checkinResult,
  onDismissCheckin,
  onScanCheckin,
  booking,
  rewards,
  appointments,
  installHint,
  openTab,
  onSaveContact,
  onSaveFinish,
  onSavePins,
  onSavePhoto,
  onRemovePhoto,
  loadPhotoUrl,
}) {
  const [tab, setTab] = useState('tarjeta')
  const [scanning, setScanning] = useState(false)
  const [scanNotice, setScanNotice] = useState('')
  const [nfcOn, setNfcOn] = useState(false)
  const nfcRef = useRef(null)

  const stamps = Math.min(customer?.promotion_visits || 0, 4)
  const ready = Boolean(customer?.promotion_used)
  const firstName = (customer?.name || '').split(' ')[0]
  const greetName = customer?.alias || firstName
  const [finish, setFinish] = useState(customer?.card_finish || 'oro')
  const [picking, setPicking] = useState(false)
  const [finishError, setFinishError] = useState('')
  useEffect(() => {
    if (customer?.card_finish) setFinish(customer.card_finish)
  }, [customer?.card_finish])
  const chooseFinish = async (id) => {
    const previous = finish
    setFinish(id)
    setFinishError('')
    try {
      await onSaveFinish?.(id)
    } catch (error) {
      setFinish(previous)
      setFinishError(error.message)
    }
  }
  const [pins, setPins] = useState(() => normalizePins(customer?.card_pins))
  const pinsKey = JSON.stringify(customer?.card_pins || [])
  useEffect(() => {
    setPins(normalizePins(customer?.card_pins))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinsKey])
  const changePins = async (next) => {
    const previous = pins
    setPins(next)
    try {
      await onSavePins?.(next)
    } catch (error) {
      setPins(previous)
      throw error
    }
  }
  const [photoUrl, setPhotoUrl] = useState('')
  const photoPath = customer?.photo_path || ''
  useEffect(() => {
    let active = true
    if (!photoPath) {
      setPhotoUrl('')
      return undefined
    }
    Promise.resolve(loadPhotoUrl ? loadPhotoUrl(photoPath) : '')
      .then((url) => active && setPhotoUrl(url || ''))
      .catch(() => active && setPhotoUrl(''))
    return () => {
      active = false
    }
  }, [photoPath, loadPhotoUrl])
  const { streak, daysLeft, lost } = getCutStreak(history)
  const level = flameLevel(streak)
  const cardName = (customer?.name || 'Cliente Hair Style').trim().split(/\s+/).slice(0, 2).join(' ')
  const since = customer?.created_at ? memberSince(customer.created_at) : null
  const [flipped, setFlipped] = useState(false)
  const [qr, setQr] = useState('')
  const token = customer?.qr_nfc_token
  useEffect(() => {
    let active = true
    if (!token) return undefined
    QRCode.toDataURL(buildCardUrl(token), {
      width: 216,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#121212', light: '#f7f2ea' },
    })
      .then((url) => active && setQr(url))
      .catch(() => {})
    return () => {
      active = false
    }
  }, [token])

  useEffect(() => () => nfcRef.current?.abort(), [])
  useEffect(() => {
    if (openTab?.tab) setTab(openTab.tab)
  }, [openTab])
  const [phone, setPhone] = useState(customer?.phone || '')
  const [alias, setAlias] = useState(customer?.alias || '')
  const [contactState, setContactState] = useState({})
  const [editingAlias, setEditingAlias] = useState(false)
  useEffect(() => {
    setPhone(customer?.phone || '')
    setAlias(customer?.alias || '')
  }, [customer?.phone, customer?.alias])
  const saveContact = async (event) => {
    event.preventDefault()
    setContactState({ busy: true })
    try {
      await onSaveContact(phone, alias)
      setContactState({})
      setEditingAlias(false)
    } catch (error) {
      setContactState({ error: error.message })
    }
  }
  const needsPhone = Boolean(onSaveContact) && customer && !customer.phone
  const [guideOpen, setGuideOpen] = useState(false)
  const openGuide = () => {
    setTab('tarjeta')
    setScanning(false)
    window.setTimeout(() => setGuideOpen(true), 250)
  }
  // Clientes que ya vieron la bienvenida pero no la guía: se muestra una vez al entrar.
  useEffect(() => {
    if (!customer || needsPhone || !welcomeSeen() || clientGuideDone()) return undefined
    const timer = window.setTimeout(() => setGuideOpen(true), 900)
    return () => window.clearTimeout(timer)
    // solo al cargar la tarjeta
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(customer), needsPhone])

  const handleRaw = (raw, source) => {
    const result = parseCardScan(raw, window.location.origin)
    if (result.type !== 'checkin') {
      setScanNotice('Ese código no es el del salón. Escanea el NFC o el QR del mostrador.')
      return
    }
    setScanning(false)
    setScanNotice('')
    onScanCheckin({ code: result.code, source: source || result.source || 'QR' })
  }

  const readNfc = async () => {
    if (nfcOn) {
      nfcRef.current?.abort()
      setNfcOn(false)
      return
    }
    try {
      const controller = new AbortController()
      nfcRef.current = controller
      const reader = new window.NDEFReader()
      await reader.scan({ signal: controller.signal })
      setNfcOn(true)
      reader.onreading = ({ message }) => {
        const record = message.records.find((item) => item.recordType === 'url' || item.recordType === 'text')
        if (!record) return setScanNotice('Esta etiqueta no es la del salón.')
        controller.abort()
        setNfcOn(false)
        handleRaw(new TextDecoder(record.encoding || 'utf-8').decode(record.data), 'NFC')
      }
    } catch {
      setNfcOn(false)
      setScanNotice('No pudimos activar el NFC. Usa la cámara para escanear el QR.')
    }
  }

  return (
    <div className="space-y-5">
      {checkinResult?.ok && (
        <div role="dialog" aria-modal="true" aria-labelledby="stamp-title" className="client-stamp-overlay">
          <GoldDust shape="ring" density={0.7} />
          <span className="client-confetti" aria-hidden="true" />
          <p className="text-sm font-bold text-[#b9ae9c]">
            {checkinResult.already ? 'Ya estabas registrado hoy' : 'Visita de hoy registrada'}
          </p>
          <div className="client-stamp">
            <BrandMark size={56} className="mx-auto" />
            <p className="text-5xl font-extrabold leading-none">
              {stamps}
              <span className="text-2xl text-[#b9ae9c]">/4</span>
            </p>
            <p className="text-[11px] font-bold text-[#b9ae9c]">sellos</p>
          </div>
          <h2 id="stamp-title" className="mt-8 px-6 text-center font-serif text-4xl font-bold italic leading-tight">
            {ready ? '¡Hoy tu corte sale a mitad de precio!' : `¡Hola, ${greetName}!`}
          </h2>
          <p className="mt-3 max-w-xs px-6 text-center text-[15px] text-[#b9ae9c]">
            Tu profesional ya sabe que llegaste.{' '}
            {ready ? 'El descuento se aplica solo al pagar.' : 'El sello se suma cuando pagues tu corte.'}
          </p>
          <button
            type="button"
            onClick={onDismissCheckin}
            className="mt-10 h-14 w-[calc(100%-3rem)] max-w-sm rounded-2xl bg-[#e4c88a] text-[17px] font-extrabold text-[#121212]"
          >
            Ver mi tarjeta
          </button>
        </div>
      )}
      {checkinResult && !checkinResult.ok && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-3xl bg-[#fbeae6] px-5 py-4 text-left text-[#8a2a1b]"
        >
          <span>
            <span className="block font-extrabold">No pudimos registrar tu visita</span>
            <span className="text-sm">{checkinResult.message}</span>
          </span>
          <button
            type="button"
            onClick={onDismissCheckin}
            aria-label="Cerrar aviso"
            className="grid h-11 w-11 place-items-center"
          >
            <X size={18} />
          </button>
        </div>
      )}

      <nav data-guide="tabs" aria-label="Mi cuenta" className="grid grid-cols-4 gap-1 rounded-full bg-[#121212] p-1">
        {TABS.map(({ id, label, ...rest }) => {
          const TabIcon = rest.Icon
          return (
            <button
              type="button"
              key={id}
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => setTab(id)}
              className={`flex min-h-11 items-center justify-center gap-1.5 rounded-full px-2 text-[13px] font-extrabold transition ${
                tab === id ? 'bg-[#e4c88a] text-[#121212]' : 'text-[#b9ae9c]'
              }`}
            >
              <TabIcon size={16} aria-hidden="true" className="hidden sm:block" />
              <span className="truncate">{label}</span>
            </button>
          )
        })}
      </nav>

      {tab === 'tarjeta' && (
        <section className="client-hero relative overflow-hidden" aria-label="Mi tarjeta">
          <div className="flex w-full items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-[15px] text-[#b9ae9c]">
              {photoUrl && (
                <img src={photoUrl} alt="" className="h-9 w-9 rounded-full border border-[#e4c88a]/60 object-cover" />
              )}
              <span>
                Hola, <span className="font-bold text-[#f7f2ea]">{greetName}</span>
              </span>
            </p>
            <button
              type="button"
              onClick={openGuide}
              className="flex min-h-11 items-center gap-1.5 rounded-full border border-[#e4c88a]/30 px-3 text-xs font-bold text-[#e4c88a]"
            >
              <HelpCircle size={15} aria-hidden="true" /> ¿Cómo se usa?
            </button>
          </div>
          <div className="relative flex w-full justify-center py-6">
            <GoldDust shape="ring" density={0.5} />
            <div data-guide="card" className="card3d relative z-10" style={finishStyle(finish)}>
              <button
                type="button"
                onClick={() => setFlipped((value) => !value)}
                aria-pressed={flipped}
                aria-label={flipped ? 'Ver el frente de la tarjeta' : 'Girar la tarjeta'}
                className="card3d__float"
              >
                <span className={`card3d__inner ${flipped ? 'is-flipped' : ''}`}>
                  <span className="client-card card3d__face" aria-hidden={flipped}>
                    {pins.length > 0 && (
                      <span className="card-pins">
                        {pins.map((pin, index) => {
                          const slot = PIN_SLOTS[index]
                          return (
                            <span
                              key={`${pin.s}-${index}`}
                              style={{
                                left: `${slot.left}%`,
                                top: `${slot.top}%`,
                                '--pin-rotate': `${slot.rotate}deg`,
                              }}
                            >
                              <CardPin shape={pin.s} color={pin.c} size={34} delay={index * 0.9} />
                            </span>
                          )
                        })}
                      </span>
                    )}
                    <span className="flex items-start justify-between">
                      <span className="card3d__lift flex items-center gap-2.5">
                        <BrandMark size={46} />
                        <span className="flex flex-col">
                          <span className="font-serif text-[22px] italic leading-none text-[var(--card-accent)]">
                            Hair Style
                          </span>
                          <span className="mt-1 text-[9px] font-bold tracking-[0.18em] text-[var(--card-muted)]">
                            SALÓN &amp; BARBERÍA
                          </span>
                        </span>
                      </span>
                      <Nfc size={26} className="text-[var(--card-accent)]" aria-hidden="true" />
                    </span>
                    <span className="block text-left">
                      <span className="mb-2 block text-[11px] tracking-wide text-[var(--card-muted)]">
                        Sellos para tu corte a mitad de precio
                      </span>
                      <Stamps count={stamps} />
                    </span>
                  </span>
                  <span className="client-card card3d__face card3d__back" aria-hidden={!flipped}>
                    <span className="card3d__band" aria-hidden="true">
                      <BrandMark size={24} shine={false} />
                    </span>
                    {photoUrl && <img src={photoUrl} alt="" className="card3d__photo" />}
                    <span className="flex items-end justify-between gap-3 text-left">
                      <span className="min-w-0 flex-1">
                        <span className="client-card__name card3d__lift block">{cardName}</span>
                        {customer?.alias && (
                          <span className="block font-serif text-[13px] italic text-[var(--card-accent)]">
                            «{customer.alias}»
                          </span>
                        )}
                        {since && (
                          <span className="mt-0.5 block text-[11px] text-[var(--card-muted)]">
                            Cliente desde {since.label}
                            <br />
                            {since.ago}
                          </span>
                        )}
                        <span className="mt-2 flex gap-4 text-[10px] leading-tight text-[var(--card-muted)]">
                          {[
                            [customer?.total_cuts || 0, 'cortes'],
                            [streak, 'racha'],
                            [customer?.total_points || 0, 'puntos'],
                          ].map(([value, label]) => (
                            <span key={label} className="flex flex-col">
                              <b className="text-base text-[var(--card-accent)]">{value}</b>
                              {label}
                            </span>
                          ))}
                        </span>
                      </span>
                      {qr && <img src={qr} alt="" className="h-16 w-16 shrink-0 rounded-lg" />}
                    </span>
                  </span>
                </span>
              </button>
              <span className="card3d__shadow" aria-hidden="true" />
            </div>
          </div>
          <p className="relative z-10 -mt-4 flex items-center gap-1.5 text-xs text-[#b9ae9c]">
            <RotateCw size={13} aria-hidden="true" />
            {flipped ? 'Muestra el QR en el salón para encontrar tu tarjeta' : 'Toca la tarjeta para girarla'}
          </p>
          <p className="relative z-10 -mt-3 text-center text-[11px] text-[#8a8173]">
            Tu tarjeta es personal: los sellos y el 50% son para ti. Un sello por día.
          </p>
          <div className="relative z-10 -mt-3 flex w-full flex-col items-center gap-3">
            <button
              type="button"
              data-guide="personalize"
              aria-expanded={picking}
              onClick={() => setPicking((value) => !value)}
              className="flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold text-[#b9ae9c]"
            >
              <Palette size={16} aria-hidden="true" /> {picking ? 'Listo' : 'Personalizar tarjeta'}
            </button>
            {picking && (
              <div className="flex w-full flex-col items-center gap-2">
                <p className="text-[15px] font-extrabold text-[#f7f2ea]">Color de la tarjeta</p>
                <div role="radiogroup" aria-label="Acabado de la tarjeta" className="flex justify-center gap-2">
                  {CARD_FINISHES.map((item) => (
                    <button
                      type="button"
                      role="radio"
                      aria-checked={finish === item.id}
                      aria-label={item.label}
                      key={item.id}
                      onClick={() => chooseFinish(item.id)}
                      className={`h-10 w-10 rounded-full border-2 transition ${finish === item.id ? 'scale-110 border-[#e4c88a]' : 'border-transparent'}`}
                      style={{ background: item.bg, boxShadow: `inset 0 0 0 1.5px ${item.accent}` }}
                    />
                  ))}
                </div>
                {onSaveContact &&
                  (editingAlias ? (
                    <form onSubmit={saveContact} className="mt-1 flex w-full max-w-xs gap-2">
                      <label className="min-w-0 flex-1">
                        <span className="sr-only">Tu alias</span>
                        <input
                          autoFocus
                          maxLength={20}
                          placeholder="¿Cómo te dicen?"
                          value={alias}
                          onChange={(event) => setAlias(event.target.value)}
                          className="h-11 w-full rounded-xl bg-white/10 px-3 text-sm font-bold outline-none focus:ring-2 focus:ring-[#e4c88a]"
                        />
                      </label>
                      <button
                        type="submit"
                        disabled={contactState.busy}
                        className="h-11 rounded-xl bg-[#e4c88a] px-3 text-sm font-extrabold text-[#121212]"
                      >
                        Guardar
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditingAlias(true)}
                      className="min-h-11 text-sm font-bold text-[#e4c88a]"
                    >
                      {customer?.alias ? `Alias: «${customer.alias}» · Cambiar` : 'Agrega tu alias a la tarjeta'}
                    </button>
                  ))}
                {editingAlias && contactState.error && (
                  <p role="alert" className="text-sm font-bold text-[#f0a493]">
                    {contactState.error}
                  </p>
                )}
                <p className="text-xs text-[#b9ae9c]" aria-live="polite">
                  Acabado: <span className="font-bold text-[#f7f2ea]">{getFinish(finish).label}</span>
                </p>
                {(onSavePins || onSavePhoto) && (
                  <CardDecorator
                    pins={pins}
                    onChangePins={changePins}
                    photoUrl={photoUrl}
                    onSavePhoto={onSavePhoto}
                    onRemovePhoto={onRemovePhoto}
                  />
                )}
              </div>
            )}
            {finishError && (
              <p role="alert" className="text-sm font-bold text-[#f0a493]">
                {finishError}
              </p>
            )}
          </div>
          <div
            data-guide="streak"
            className="client-streak rise-in relative z-10 flex w-full items-center gap-3 rounded-2xl border border-[#e4c88a]/20 bg-[#1d1b18] px-3 py-2"
          >
            {level ? (
              <GoldFlame level={level} width={48} height={60} className="shrink-0" />
            ) : (
              <span className="grid h-[60px] w-12 shrink-0 place-items-center text-[#5a534a]">
                <Flame size={26} aria-hidden="true" />
              </span>
            )}
            <span className="min-w-0 flex-1 text-left">
              {streak > 0 ? (
                <>
                  <span className="block font-extrabold">
                    Racha de{' '}
                    <span className="text-[#e4c88a]">
                      {streak} corte{streak === 1 ? '' : 's'}
                    </span>
                  </span>
                  <span className={`block text-xs ${daysLeft <= 7 ? 'font-bold text-[#f0c98a]' : 'text-[#b9ae9c]'}`}>
                    {daysLeft <= 7
                      ? `Se apaga en ${daysLeft} día${daysLeft === 1 ? '' : 's'}`
                      : `Vuelve en los próximos ${daysLeft} días para mantenerla`}
                  </span>
                </>
              ) : (
                <>
                  <span className="block font-extrabold">{lost ? 'Tu racha se apagó' : 'Enciende tu racha'}</span>
                  <span className="block text-xs text-[#b9ae9c]">
                    {lost ? 'Empieza una nueva con tu próximo corte.' : 'Cada corte seguido aviva la llama.'}
                  </span>
                </>
              )}
            </span>
            {(streak === 0 || daysLeft <= 7) && (
              <button
                type="button"
                onClick={() => setTab('agendar')}
                className="min-h-11 shrink-0 rounded-xl px-2 text-sm font-extrabold text-[#e4c88a]"
              >
                Agendar
              </button>
            )}
          </div>
          <div className="rise-in relative z-10 text-center">
            <p className="font-serif text-3xl italic leading-tight">
              {ready ? (
                <>
                  Hoy tu corte sale <span className="text-[#e4c88a]">a mitad</span>
                </>
              ) : (
                <>
                  Te falta{4 - stamps === 1 ? '' : 'n'}{' '}
                  <span className="text-[#e4c88a]">
                    {4 - stamps} corte{4 - stamps === 1 ? '' : 's'}
                  </span>
                </>
              )}
            </p>
            <p className="mt-1.5 text-sm text-[#b9ae9c]">
              {ready
                ? 'Escanea el QR del mostrador al llegar y el descuento se aplica al pagar.'
                : 4 - stamps === 1
                  ? 'El siguiente después de ese sale a mitad de precio.'
                  : 'El siguiente después de esos sale a mitad de precio.'}
            </p>
          </div>
          <div className="rise-in rise-in--2 relative z-10 flex w-full flex-col gap-3">
            <button
              type="button"
              data-guide="book"
              onClick={() => setTab('agendar')}
              className="flex h-[58px] items-center justify-center gap-2.5 rounded-2xl bg-[#e4c88a] text-[17px] font-extrabold text-[#121212]"
            >
              <CalendarDays size={20} aria-hidden="true" /> Agendar una cita
            </button>
            <button
              type="button"
              data-guide="scan"
              onClick={() => {
                setScanNotice('')
                setScanning((value) => !value)
              }}
              className="flex h-[58px] items-center justify-center gap-2.5 rounded-2xl border border-[#f7f2ea]/20 text-base font-bold"
            >
              <ScanLine size={20} aria-hidden="true" /> {scanning ? 'Cerrar cámara' : 'Ya llegué: escanear'}
            </button>
          </div>
          {scanning && (
            <div className="w-full rounded-2xl bg-[#1d1b18] p-3">
              <Suspense fallback={<p className="p-4 text-sm text-[#b9ae9c]">Abriendo cámara…</p>}>
                <QrScanner onScan={(value) => handleRaw(value, 'QR')} onError={() => {}} />
              </Suspense>
              {nfcSupported() && (
                <button
                  type="button"
                  onClick={readNfc}
                  className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#e4c88a]/40 font-bold text-[#e4c88a]"
                >
                  <Nfc size={18} aria-hidden="true" /> {nfcOn ? 'Acerca el celular a la etiqueta…' : 'Usar NFC'}
                </button>
              )}
              <p className="mt-2 text-center text-xs text-[#b9ae9c]">
                Apunta al QR del mostrador o acerca el celular a la etiqueta NFC.
              </p>
            </div>
          )}
          {scanNotice && (
            <p role="alert" className="w-full rounded-xl bg-[#fbeae6] p-3 text-sm font-bold text-[#8a2a1b]">
              {scanNotice}
            </p>
          )}
          <div
            data-guide="points"
            className="flex w-full items-center justify-between rounded-2xl border border-[#e4c88a]/20 bg-[#1d1b18] p-4"
          >
            <span>
              <span className="block text-sm text-[#b9ae9c]">Tus puntos</span>
              <span className="text-2xl font-extrabold text-[#e4c88a]">{customer?.total_points || 0}</span>
            </span>
            <button
              type="button"
              onClick={() => setTab('premios')}
              className="min-h-11 rounded-xl px-3 text-sm font-extrabold text-[#e4c88a]"
            >
              Ver premios
            </button>
          </div>
        </section>
      )}

      {!needsPhone && customer && (
        <WelcomeWallet
          name={greetName}
          points={customer.total_points}
          onClose={() => {
            if (!clientGuideDone()) openGuide()
          }}
        />
      )}
      {guideOpen && <ClientGuide onClose={() => setGuideOpen(false)} />}
      {needsPhone && (
        <div role="dialog" aria-modal="true" aria-labelledby="contact-title" className="quick-charge">
          <form onSubmit={saveContact} className="quick-charge__panel space-y-4 text-left">
            <h2 id="contact-title" className="font-serif text-2xl font-bold italic">
              Completa tu tarjeta
            </h2>
            <p className="text-sm text-[#b9ae9c]">
              Tu celular nos ayuda a reconocerte aunque otro cliente tenga tu mismo nombre, y a avisarte por WhatsApp si
              cambia tu cita.
            </p>
            <label className="block text-sm font-bold">
              Celular (WhatsApp)
              <input
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                placeholder="300 123 4567"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                className="mt-1.5 h-12 w-full rounded-xl bg-white/10 px-3 text-base font-bold outline-none focus:ring-2 focus:ring-[#e4c88a]"
              />
            </label>
            <label className="block text-sm font-bold">
              ¿Cómo te dicen en el salón? <span className="font-normal text-[#b9ae9c]">(opcional)</span>
              <input
                maxLength={20}
                placeholder="Ej.: Pipe, La Mona, Profe"
                value={alias}
                onChange={(event) => setAlias(event.target.value)}
                className="mt-1.5 h-12 w-full rounded-xl bg-white/10 px-3 text-base font-bold outline-none focus:ring-2 focus:ring-[#e4c88a]"
              />
            </label>
            {contactState.error && (
              <p role="alert" className="rounded-xl bg-[#fbeae6] p-3 text-sm font-bold text-[#8a2a1b]">
                {contactState.error}
              </p>
            )}
            <button
              type="submit"
              disabled={contactState.busy}
              className="h-14 w-full rounded-2xl bg-[#e4c88a] text-lg font-extrabold text-[#121212] disabled:opacity-50"
            >
              {contactState.busy ? 'Guardando…' : 'Guardar y ver mi tarjeta'}
            </button>
          </form>
        </div>
      )}
      {tab === 'tarjeta' && installHint}
      {tab === 'tarjeta' && appointments && <div data-guide="appointments">{appointments}</div>}
      {tab === 'agendar' && booking}
      {tab === 'premios' && rewards}
      {tab === 'historial' && (
        <section className="rounded-[2rem] bg-[#121212] p-5 text-left text-[#f7f2ea]">
          <h2 className="font-serif text-2xl font-bold italic">Tu historial</h2>
          {!history.length && !visits.length && (
            <p className="mt-3 text-sm text-[#b9ae9c]">Todavía no hay visitas registradas.</p>
          )}
          <ul className="mt-3">
            {history.map((item, index) => (
              <li key={`s-${index}`} className="flex items-center gap-3 border-b border-[#f7f2ea]/10 py-3">
                <span className="w-14 text-[13px] font-extrabold text-[#e4c88a]">{shortDate(item.created_at)}</span>
                <span className="flex-1">
                  <span className="block font-bold">{item.service_type}</span>
                  <span className="block text-xs text-[#b9ae9c]">{item.staff_name || 'Hair Style'}</span>
                </span>
                <span className="text-xs font-extrabold text-[#b9ae9c]">{money(item.price)}</span>
              </li>
            ))}
            {visits.map((visit) => (
              <li key={visit.id} className="flex items-center gap-3 border-b border-[#f7f2ea]/10 py-3">
                <span className="w-14 text-[13px] font-extrabold text-[#e4c88a]">
                  {shortDate(`${visit.visit_date}T12:00:00`)}
                </span>
                <span className="flex-1 font-bold">Visita</span>
                <span className="text-xs font-extrabold text-[#b9ae9c]">{visit.source}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
