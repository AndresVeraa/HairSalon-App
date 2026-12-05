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
