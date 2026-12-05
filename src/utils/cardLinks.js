// Las tarjetas guardan un enlace (QR o NFC) que abre la app con la tarjeta ya
// reconocida: https://<dominio>/?tarjeta=<token>. Las tarjetas antiguas
// guardan solo el token; ambos formatos se aceptan al escanear.

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{6,100}$/

export const isValidCardToken = (value) => TOKEN_PATTERN.test(String(value || ''))

export const buildCardUrl = (token, origin = window.location.origin) =>
  `${origin}/?tarjeta=${encodeURIComponent(token)}`

export const getEnrollmentUrl = (origin = window.location.origin) => `${origin}/?registro=1`

// Enlace del NFC/QR fijo de la barbería: registra la visita del día.
// `via` distingue la etiqueta NFC del QR impreso en el historial.
export const buildCheckinUrl = (code, via = 'qr', origin = window.location.origin) =>
  `${origin}/?visita=${encodeURIComponent(code)}&via=${via}`

// Devuelve { type: 'card', token } | { type: 'checkin', code, source } | { type: 'enroll' } | { type: 'invalid', reason }
export const parseCardScan = (raw, origin = window.location.origin) => {
  const value = String(raw || '').trim()
  if (!value) return { type: 'invalid', reason: 'No se leyó ningún código.' }

  if (/^https?:\/\//i.test(value)) {
    let url
    try {
      url = new URL(value)
    } catch {
      return { type: 'invalid', reason: 'El código no es un enlace válido.' }
    }
    if (url.origin !== origin) {
      return { type: 'invalid', reason: 'Este código no pertenece a Hair Style.' }
    }
    const checkinCode = url.searchParams.get('visita')
    if (checkinCode) {
      return isValidCardToken(checkinCode)
        ? { type: 'checkin', code: checkinCode, source: url.searchParams.get('via') === 'nfc' ? 'NFC' : 'QR' }
        : { type: 'invalid', reason: 'El código de la barbería no es válido.' }
    }
    const token = url.searchParams.get('tarjeta')
    if (token) {
      return isValidCardToken(token)
        ? { type: 'card', token }
        : { type: 'invalid', reason: 'La tarjeta no tiene un código válido.' }
    }
    if (url.searchParams.get('registro') === '1') return { type: 'enroll' }
    return { type: 'invalid', reason: 'Este enlace no es una tarjeta Hair Style.' }
  }

  return isValidCardToken(value)
    ? { type: 'card', token: value }
    : { type: 'invalid', reason: 'El código leído no es una tarjeta válida.' }
}

// Últimos 4 caracteres para mostrar la tarjeta sin exponer el token completo.
// Espacio de no separación: el número nunca se parte en dos líneas.
export const maskCardToken = (token) => `••••\u00A0${String(token || '').slice(-4).toUpperCase()}`
