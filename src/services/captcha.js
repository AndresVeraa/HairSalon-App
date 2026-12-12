// CAPTCHA invisible (Cloudflare Turnstile) para todo lo que manda correos o inicia sesión.
// Supabase verifica el token: así un robot no puede gastar el cupo diario de correos.
// La clave del sitio es pública (va en el navegador); la clave secreta está solo en Supabase.
// Widget «Hair Style app» en Cloudflare (dominios: hairstylewallet.com y hairstyle-co-nu.vercel.app).
// En local (localhost) no se usa: Cloudflare rechazaría ese dominio.
const PRODUCTION_SITE_KEY = '0x4AAAAAAGrrU6-FRMFSIIJp'
const isLocal = typeof window !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)
export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || (isLocal ? '' : PRODUCTION_SITE_KEY)

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
const TIMEOUT_MS = 12000

let scriptPromise = null
let busy = null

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

// Cada llamada crea un widget nuevo, espera su token y lo quita. Es invisible: solo aparece
// una casilla abajo si Cloudflare necesita que la persona confirme.
function solve() {
  return new Promise((resolve, reject) => {
    const box = document.createElement('div')
    box.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9999'
    document.body.appendChild(box)
    let id = null
    const finish = (error, token) => {
      clearTimeout(timer)
      setTimeout(() => {
        try {
          if (id !== null) window.turnstile.remove(id)
        } catch {
          // el widget ya no existe
        }
        box.remove()
      }, 0)
      if (error) reject(error)
      else resolve(token)
    }
    const timer = setTimeout(
      () => finish(new Error('La verificación de seguridad tardó demasiado. Inténtalo otra vez.')),
      TIMEOUT_MS,
    )
    id = window.turnstile.render(box, {
      sitekey: TURNSTILE_SITE_KEY,
      appearance: 'interaction-only',
      language: 'es',
      callback: (token) => finish(null, token),
      'error-callback': () => {
        finish(new Error('La verificación de seguridad falló. Recarga la página e inténtalo otra vez.'))
        return true
      },
    })
  })
}

// Devuelve un token nuevo (cada token sirve una sola vez). Sin clave configurada, no hace nada.
// Si la verificación no responde, se sigue sin token: Supabase decide. Así un problema de
// Cloudflare nunca deja a un cliente sin poder entrar mientras la protección no esté activa.
export async function getCaptchaToken() {
  if (!TURNSTILE_SITE_KEY || typeof window === 'undefined') return undefined
  try {
    await loadScript()
    if (!busy) busy = solve().finally(() => (busy = null))
    return await busy
  } catch (error) {
    console.warn('[captcha]', error.message)
    return undefined
  }
}
