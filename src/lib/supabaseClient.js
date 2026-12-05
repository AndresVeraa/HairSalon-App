import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)
export const isLocalDemoEnabled = import.meta.env.VITE_ENABLE_LOCAL_DEMO === 'true'

// La sesión queda guardada en el dispositivo y se renueva sola: el cliente no
// vuelve a iniciar sesión hasta que toque "Cerrar sesión".
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null
