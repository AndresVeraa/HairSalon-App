// CAPTCHA invisible (Cloudflare Turnstile) para todo lo que manda correos o inicia sesión.
// Supabase verifica el token: así un robot no puede gastar el cupo diario de correos.
// La clave del sitio es pública (va en el navegador); la clave secreta está solo en Supabase.
// Widget «Hair Style app» en Cloudflare (dominios: hairstylewallet.com y hairstyle-co-nu.vercel.app).
// En local (localhost) no se usa: Cloudflare rechazaría ese dominio.
const PRODUCTION_SITE_KEY = '0x4AAAAAAGrrU6-FRMFSIIJp'
const isLocal = typeof window !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)
export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || (isLocal ? '' : PRODUCTION_SITE_KEY)

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
const TIMEOUT_MS = 30000

let scriptPromise = null
let widgetId = null
let pending = null

function loadScript() {
  if (window.turnstile) return Promise.resolve()
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = SCRIPT_URL
      script.async = true
      script.onload = () => resolve()
      script.onerror = () => {
        scriptPromise = null
        reject(new Error('No se pudo cargar la verificación de seguridad. Revisa tu internet e inténtalo otra vez.'))
      }
      document.head.appendChild(script)
    })
  }
  return scriptPromise
}

// Contenedor fijo abajo: solo se ve si Cloudflare necesita que la persona toque la casilla.
function container() {
  let box = document.getElementById('hs-captcha')
  if (!box) {
    box = document.createElement('div')
    box.id = 'hs-captcha'
    box.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9999'
    document.body.appendChild(box)
  }
  return box
}

function settle(error, token) {
  if (!pending) return
  const { resolve, reject, timer } = pending
  pending = null
  clearTimeout(timer)
  if (error) reject(error)
  else resolve(token)
}

function ensureWidget() {
  if (widgetId !== null) return widgetId
  widgetId = window.turnstile.render(container(), {
    sitekey: TURNSTILE_SITE_KEY,
    execution: 'execute',
    appearance: 'interaction-only',
    language: 'es',
    callback: (token) => settle(null, token),
    'error-callback': () => {
      settle(new Error('La verificación de seguridad falló. Inténtalo otra vez.'))
      return true
    },
    'expired-callback': () => window.turnstile.reset(widgetId),
  })
  return widgetId
}

// Devuelve un token nuevo (cada token sirve una sola vez). Sin clave configurada, no hace nada.
export async function getCaptchaToken() {
  if (!TURNSTILE_SITE_KEY || typeof window === 'undefined') return undefined
  await loadScript()
  if (pending) settle(new Error('Se canceló la verificación anterior.'))
  const id = ensureWidget()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => settle(new Error('La verificación de seguridad tardó demasiado. Inténtalo otra vez.')),
      TIMEOUT_MS,
    )
    pending = { resolve, reject, timer }
    window.turnstile.reset(id)
    window.turnstile.execute(id)
  })
}
