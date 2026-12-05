import { useState } from 'react'
import { updatePassword } from '../../services/authService'

const field =
  'mt-1.5 w-full rounded-xl border border-[#d9cdb8] bg-white px-4 py-3.5 text-base text-[#121212] outline-none transition focus:border-[#8b5e3c] focus:ring-2 focus:ring-[#c9a15c]/40'

export default function NewPasswordView({ onDone }) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event) => {
    event.preventDefault()
    if (password.length < 8) return setError('Usa al menos 8 caracteres.')
    if (password !== confirm) return setError('Las dos contraseñas no coinciden.')
    setSaving(true)
    setError('')
    try {
      await updatePassword(password)
      onDone()
    } catch (updateError) {
      setError(updateError.message || 'No se pudo guardar la contraseña.')
      setSaving(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f2ea] px-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4">
        <h1 className="font-serif text-3xl text-[#121212]">Crea tu contraseña nueva</h1>
        <p className="text-[15px] text-[#5a534a]">La usarás para entrar al acceso del equipo con tu correo.</p>
        <label className="block text-sm font-semibold text-[#121212]">
          Contraseña nueva
          <input
            type="password"
            required
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={field}
          />
        </label>
        <label className="block text-sm font-semibold text-[#121212]">
          Repítela
          <input
            type="password"
            required
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className={field}
          />
        </label>
        {error && (
          <p role="alert" className="rounded-xl bg-[#fbeae6] px-4 py-3 text-sm font-medium text-[#8a2a1b]">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={saving}
          className="w-full rounded-2xl bg-[#121212] px-5 py-4 text-base font-semibold text-[#f7f2ea] disabled:opacity-50"
        >
          {saving ? 'Guardando…' : 'Guardar contraseña'}
        </button>
      </form>
    </main>
  )
}
