// Sexo elegido al crear la cuenta: se guarda en este celular y se aplica al entrar por primera vez
// (la cuenta todavía no existe cuando se llena el formulario).
export const PENDING_GENDER_KEY = 'hs_pending_gender'

export const rememberPendingGender = (gender) => {
  try {
    window.localStorage.setItem(PENDING_GENDER_KEY, gender)
  } catch {
    // sin almacenamiento local: se preguntará al pedir la primera cita
  }
}

export const readPendingGender = () => {
  try {
    const value = window.localStorage.getItem(PENDING_GENDER_KEY)
    return ['hombre', 'mujer', 'sin_dato'].includes(value) ? value : ''
  } catch {
    return ''
  }
}
