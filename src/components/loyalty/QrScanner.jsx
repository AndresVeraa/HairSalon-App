import { useEffect, useId, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'

const inAppBrowser = () =>
  typeof navigator !== 'undefined' && /FBAN|FBAV|Instagram|WhatsApp|Line\/|TikTok/i.test(navigator.userAgent || '')

const friendly = (error) => {
  const text = String(error?.name || error?.message || error || '')
  if (/NotAllowed|Permission/i.test(text)) {
    return 'No diste permiso a la cámara. Toca el candado junto a la dirección, permite la cámara y vuelve a intentar.'
  }
  if (/NotFound|Overconstrained|no camera/i.test(text)) return 'No encontramos una cámara en este dispositivo.'
  if (/NotReadable|in use|TrackStart/i.test(text))
    return 'La cámara está ocupada por otra app. Ciérrala y vuelve a intentar.'
  if (/secure|https/i.test(text)) return 'La cámara solo funciona en la dirección segura (https) de la app.'
  return 'No pudimos abrir la cámara. Vuelve a intentar.'
}

// Lector QR: abre la cámara trasera al montarse, sin botones extra.
// Los callbacks se guardan en refs para que la cámara no se reinicie en cada render.
export default function QrScanner({ onScan, onError }) {
  const elementId = `qr-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const onScanRef = useRef(onScan)
  const onErrorRef = useRef(onError)
  const [status, setStatus] = useState('starting') // starting | scanning | error
  const [message, setMessage] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    onScanRef.current = onScan
    onErrorRef.current = onError
  }, [onScan, onError])

  useEffect(() => {
    let active = true
    let lastText = ''
    let lastAt = 0
    const scanner = new Html5Qrcode(elementId, { verbose: false })
    setStatus('starting')
    setMessage('')

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setStatus('error')
      setMessage(friendly('https'))
      return undefined
    }

    scanner
      .start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: (width, height) => {
            const size = Math.floor(Math.min(width, height) * 0.7)
            return { width: size, height: size }
          },
        },
        (decodedText) => {
          // Evita leer el mismo código varias veces seguidas; si el código no
          // sirve, la cámara sigue abierta para intentar con otro.
          const now = Date.now()
          if (decodedText === lastText && now - lastAt < 2500) return
          lastText = decodedText
          lastAt = now
          onScanRef.current?.(decodedText)
        },
        () => {
          /* cada cuadro sin QR: no es un error */
        },
      )
      .then(() => {
        if (!active) scanner.stop().catch(() => {})
        else setStatus('scanning')
      })
      .catch((error) => {
        if (!active) return
        setStatus('error')
        setMessage(friendly(error))
        onErrorRef.current?.(error)
      })

    return () => {
      active = false
      if (scanner.isScanning) scanner.stop().catch(() => {})
    }
  }, [elementId, attempt])

  return (
    <div className="w-full">
      <div id={elementId} className="w-full overflow-hidden rounded-xl bg-black [&_video]:w-full" />
      {status === 'starting' && (
        <p className="p-3 text-center text-sm text-[#b9ae9c]">
          Abriendo cámara… si el celular pregunta, toca “Permitir”.
        </p>
      )}
      {status === 'error' && (
        <div role="alert" className="mt-2 space-y-2 rounded-xl bg-[#fbeae6] p-3 text-sm font-bold text-[#8a2a1b]">
          <p>{message}</p>
          {inAppBrowser() && (
            <p className="font-normal">
              Estás dentro de WhatsApp o Instagram. Abre la app en Chrome o Safari (menú ⋮ › “Abrir en el navegador”).
            </p>
          )}
          <button
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
            className="min-h-11 rounded-lg bg-[#8a2a1b] px-3 text-white"
          >
            Intentar de nuevo
          </button>
        </div>
      )}
    </div>
  )
}
