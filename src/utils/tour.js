// El recorrido de bienvenida se ve una sola vez por celular.
const TOUR_KEY = 'hairstyle_tour_done'
export const tourDone = () => {
  try {
    return window.localStorage.getItem(TOUR_KEY) === '1'
  } catch {
    return false
  }
}
export const markTourDone = () => {
  try {
    window.localStorage.setItem(TOUR_KEY, '1')
  } catch {
    /* sin almacenamiento */
  }
}

// Guía paso a paso dentro de la app del cliente (después de iniciar sesión).
export const clientGuideDone = () => {
  try {
    return window.localStorage.getItem('hairstyle_client_guide_done') === '1'
  } catch {
    return true
  }
}
export const welcomeSeen = () => {
  try {
    return window.localStorage.getItem('hairstyle_welcome_done') === '1'
  } catch {
    return true
  }
}
