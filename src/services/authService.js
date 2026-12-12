import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'
import { getCaptchaToken } from './captcha'

const requireSupabase = () => {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase no está configurado. Define las variables del archivo .env.')
  }
  return supabase
}

// Mensaje claro cuando Supabase rechaza la verificación de seguridad.
const friendly = (error) =>
  /captcha/i.test(error?.message || '')
    ? new Error('No pudimos comprobar que eres una persona. Recarga la página e inténtalo otra vez.')
    : error

export async function signIn({ email, password }) {
  const client = requireSupabase()
  const captchaToken = await getCaptchaToken()
  const { data, error } = await client.auth.signInWithPassword({ email, password, options: { captchaToken } })
  if (error) throw friendly(error)
  return data
}

// Los correos (entrar, crear cuenta, cambiar contraseña) traen un enlace a la propia app
// (…vercel.app/?token_hash=…&type=…) en vez de a supabase.co: así no parecen spam.
// Aquí se canjea ese código por la sesión y se limpia la dirección.
export async function consumeEmailLink() {
  if (!isSupabaseConfigured || !supabase || typeof window === 'undefined') return null
  const url = new URL(window.location.href)
  const tokenHash = url.searchParams.get('token_hash')
  const type = url.searchParams.get('type')
  if (!tokenHash || !type) return null
  url.searchParams.delete('token_hash')
  url.searchParams.delete('type')
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
  if (error) throw new Error('Este enlace ya se usó o venció. Pide uno nuevo desde «Iniciar sesión».')
  return type
}

export async function requestClientMagicLink(email, { allowSignUp = true } = {}) {
  const client = requireSupabase()
  const captchaToken = await getCaptchaToken()
  const { error } = await client.auth.signInWithOtp({
    email: email.trim().toLowerCase(),
    options: { shouldCreateUser: allowSignUp, emailRedirectTo: window.location.origin, captchaToken },
  })
  if (error) {
    if (!allowSignUp && /signups not allowed|user not found/i.test(error.message)) {
      throw new Error('No encontramos una Wallet con ese correo. Si es tu primer acceso, escanea tu tarjeta.')
    }
    throw friendly(error)
  }
}

export async function createEnrollmentInvitation({
  email,
  qrNfcToken,
  name,
  purpose = 'Self-enrollment',
  phone,
  alias,
}) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('create_enrollment_invitation', {
    p_email: email,
    p_qr_nfc_token: qrNfcToken,
    p_name: name || null,
    p_purpose: purpose,
    p_phone: phone || null,
    p_alias: alias || null,
  })
  if (error) throw error
  return data
}

// Cuenta nueva del equipo (barbero o estilista). Queda sin permisos hasta que la
// dueña la enlace en Ajustes › Equipo.
export async function signUpStaff({ name, email, password }) {
  const client = requireSupabase()
  const captchaToken = await getCaptchaToken()
  const { error } = await client.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: {
      emailRedirectTo: window.location.origin,
      data: { full_name: name?.trim() || '', team: true },
      captchaToken,
    },
  })
  if (error) throw friendly(error)
}

export async function requestPasswordReset(email) {
  const client = requireSupabase()
  const captchaToken = await getCaptchaToken()
  const { error } = await client.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: window.location.origin,
    captchaToken,
  })
  if (error) throw friendly(error)
}

export async function updatePassword(password) {
  const client = requireSupabase()
  const { error } = await client.auth.updateUser({ password })
  if (error) throw error
}

export async function claimPendingEnrollment() {
  const client = requireSupabase()
  const { data, error } = await client.rpc('claim_pending_enrollment')
  if (error) throw error
  return data
}

export async function signOut() {
  const client = requireSupabase()
  const { error } = await client.auth.signOut()
  if (error) throw error
}

export async function getCurrentSession() {
  const client = requireSupabase()
  const { data, error } = await client.auth.getSession()
  if (error) throw error
  return data.session
}

export async function getCurrentProfile() {
  const client = requireSupabase()
  const { data, error } = await client.from('profiles').select('role, customer_id, staff_id').single()
  if (error) throw error
  return data
}

export function subscribeToAuthChanges(onChange) {
  const client = requireSupabase()
  const { data } = client.auth.onAuthStateChange((event, session) => onChange(session, event))
  return () => data.subscription.unsubscribe()
}
