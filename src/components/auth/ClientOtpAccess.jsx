import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createCustomerToken } from '../../utils/customerTokens'

const QrScanner = lazy(() => import('../loyalty/QrScanner'))

export default function ClientOtpAccess({ onRequestMagicLink, loading, error, enrollmentMode = false }) {
  const [token, setToken] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [scannerOpen, setScannerOpen] = useState(false)
  const [nfcMessage, setNfcMessage] = useState('')
  const [submitState, setSubmitState] = useState('idle')
  const [submittedEmail, setSubmittedEmail] = useState('')
  const [changingEmail, setChangingEmail] = useState(false)
  const activeRef = useRef(true)
  const readerRef = useRef(null)
  const [nfcScanning, setNfcScanning] = useState(false)
  const [generatedToken] = useState(() => (enrollmentMode ? createCustomerToken() : ''))
  const requestPending = submitState === 'sending' || submitState === 'resending'

  useEffect(() => {
    activeRef.current = true
    return () => {
      activeRef.current = false
      readerRef.current?.abort().catch(() => {})
    }
  }, [])

  const stopNfc = () => {
    readerRef.current?.abort().catch(() => {})
    readerRef.current = null
    setNfcScanning(false)
  }

  const resolveCardToken = (value) => {
    const normalizedToken = String(value || '').trim()
    try {
      const url = new URL(normalizedToken)
      if (url.origin === window.location.origin && url.searchParams.get('registro') === '1') {
        window.location.assign(url.toString())
        return
      }
      setNfcMessage('El código QR no es una tarjeta ni un enlace de registro Hair Style.')
      return
    } catch {
      // A raw card token is not a URL.
    }
    if (!normalizedToken || normalizedToken.length > 100 || /\s/.test(normalizedToken)) {
      setNfcMessage('El código leído no es un token de tarjeta válido.')
      return
    }
    setToken(normalizedToken)
    setNfcMessage('Tarjeta identificada. Verifica el correo asociado para recibir el enlace.')
    setScannerOpen(false)
  }

  const startNfc = async () => {
    if (nfcScanning) {
      stopNfc()
      setNfcMessage('Lectura NFC cancelada.')
      return
    }
    if (!('NDEFReader' in window)) {
      setNfcMessage('Este navegador no permite NFC web. Usa el QR o escribe el token de la tarjeta.')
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
            const value = new TextDecoder(record.encoding || 'utf-8').decode(record.data).trim()
            try {
              const enrollmentUrl = new URL(value)
              if (
                enrollmentUrl.origin === window.location.origin &&
                enrollmentUrl.searchParams.get('registro') === '1'
              ) {
                reader.abort().catch(() => {})
                readerRef.current = null
                setNfcScanning(false)
                window.location.assign(enrollmentUrl.toString())
                return
              }
            } catch {
              reader.abort().catch(() => {})
              readerRef.current = null
              setNfcScanning(false)
              setNfcMessage('La etiqueta NFC no contiene un enlace de registro válido.')
              return
            }
            reader.abort().catch(() => {})
            readerRef.current = null
            setNfcScanning(false)
            setNfcMessage('Esta etiqueta no pertenece a Hair Style.')
            return
          }
          if (record.recordType === 'text') {
            const value = new TextDecoder(record.encoding || 'utf-8').decode(record.data).trim()
            reader.onreading = null
            reader.abort().catch(() => {})
            readerRef.current = null
            setNfcScanning(false)
            resolveCardToken(value)
            return
          }
        }
      }
      reader.onreadingerror = () => setNfcMessage('No se pudo leer la tarjeta. Intenta de nuevo o usa el QR.')
    } catch (nfcError) {
      setNfcMessage(nfcError.message)
      setNfcScanning(false)
      readerRef.current = null
    }
  }

  const requestLink = async (event) => {
    event.preventDefault()
    setSubmitState('sending')
    try {
      await onRequestMagicLink({ token: token || generatedToken, name, email })
      setSubmittedEmail(email)
      setChangingEmail(false)
      setSubmitState('sent')
    } catch {
      // El mensaje de error llega por la prop "error" desde App.
      setSubmitState('retry')
    }
  }

  return (
    <section className="mt-8 rounded-3xl border border-[#c9a15c]/30 bg-white p-5 text-left">
      <p className="text-xs font-black uppercase tracking-[0.2em] text-[#8b5e3c]">Cliente</p>
      <h2 className="mt-2 text-2xl font-black text-[#121212]">Entra con tu tarjeta</h2>
      <p className="mt-2 text-sm text-[#5a534a]">
        {enrollmentMode
          ? 'Escribe tu nombre y correo. Te enviaremos un enlace para activar tu Wallet.'
          : '¿Ya tienes Wallet? Escribe tu correo. ¿Primer acceso con una tarjeta de recepción? Escanea el QR/NFC o escribe el token.'}
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setScannerOpen((value) => !value)}
          className="rounded-xl bg-[#121212] px-3 py-2 text-xs font-black uppercase text-[#e4c88a]"
        >
          {scannerOpen ? 'Cerrar cámara' : 'Escanear QR'}
        </button>
        <button
          type="button"
          onClick={startNfc}
          className="rounded-xl border border-[#c9a15c]/50 px-3 py-2 text-xs font-black uppercase text-[#8b5e3c]"
        >
          {nfcScanning ? 'Detener NFC' : 'Leer NFC'}
        </button>
      </div>
      {scannerOpen && (
        <div className="mt-4 overflow-hidden rounded-2xl border border-[#c9a15c]/20 p-2">
          <Suspense fallback={<p className="p-3 text-sm text-slate-500">Cargando lector QR...</p>}>
            <QrScanner onScan={resolveCardToken} onError={(scanError) => setNfcMessage(scanError.message)} />
          </Suspense>
        </div>
      )}
      {nfcMessage && <p className="mt-3 text-xs font-bold text-[#8b5e3c]">{nfcMessage}</p>}
      {changingEmail && (
        <p role="status" className="mt-3 text-sm font-bold text-[#8b5e3c]">
          Ingresa el nuevo correo para continuar.
        </p>
      )}
      <form onSubmit={requestLink} className="mt-5 space-y-4">
        <fieldset disabled={requestPending} className="space-y-4 disabled:opacity-60">
          {!enrollmentMode && (
            <input
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder="Token de tarjeta (opcional)"
              aria-label="Token de la tarjeta QR/NFC, solo para el primer acceso"
              className="w-full rounded-2xl bg-[#f7f2ea] px-4 py-3 font-bold"
            />
          )}
          <div className="grid gap-3 md:grid-cols-2">
            <input
              required
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={changingEmail ? 'Escribe el nuevo correo' : 'Tu correo electrónico'}
              className="w-full rounded-2xl bg-[#f7f2ea] px-4 py-3 font-bold"
            />
            {enrollmentMode && (
              <input
                required
                minLength={2}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Nombre completo"
                className="w-full rounded-2xl bg-[#f7f2ea] px-4 py-3 font-bold"
              />
            )}
          </div>
          <button
            type="submit"
            disabled={loading || requestPending}
            className="w-full rounded-2xl bg-[#c9a15c] px-4 py-3 font-black text-[#121212] disabled:opacity-50"
          >
            {submitState === 'sending'
              ? 'Enviando enlace...'
              : submitState === 'resending'
                ? 'Reenviando enlace...'
                : submitState === 'retry'
                  ? 'Reintentar envío'
                  : enrollmentMode
                    ? 'Crear mi Wallet'
                    : 'Enviar enlace por correo'}
          </button>
        </fieldset>
      </form>
      {(submitState === 'sent' || submitState === 'resending') && (
        <div
          role="status"
          className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          <p className="font-black">{submitState === 'resending' ? 'Reenviando enlace...' : 'Enlace enviado'}</p>
          <p className="mt-1">Revisa {submittedEmail}. El enlace puede tardar unos minutos en llegar.</p>
          <button
            type="button"
            disabled={requestPending}
            onClick={() => {
              setEmail('')
              setChangingEmail(true)
              setSubmitState('idle')
            }}
            className="mt-2 text-xs font-black underline disabled:opacity-50"
          >
            Cambiar correo
          </button>
          <button
            type="button"
            disabled={requestPending}
            onClick={async () => {
              setSubmitState('resending')
              try {
                await onRequestMagicLink({ token: token || generatedToken, name, email: submittedEmail })
                setSubmitState('sent')
              } catch {
                setSubmitState('retry')
              }
            }}
            className="ml-4 text-xs font-black underline disabled:opacity-50"
          >
            Reenviar enlace
          </button>
        </div>
      )}
      {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}
    </section>
  )
}
