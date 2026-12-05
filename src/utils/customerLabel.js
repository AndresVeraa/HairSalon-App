// Cómo distinguir a dos clientes con el mismo nombre: alias y últimos dígitos del celular.
export const phoneTail = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '')
  return digits.length >= 4 ? `••${digits.slice(-4)}` : ''
}

// Nombres que se repiten en la lista (sin tildes ni mayúsculas).
const key = (name) =>
  String(name || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
export const repeatedNames = (customers = []) => {
  const counts = new Map()
  customers.forEach((item) => counts.set(key(item.name), (counts.get(key(item.name)) || 0) + 1))
  return (name) => (counts.get(key(name)) || 0) > 1
}
