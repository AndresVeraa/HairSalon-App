import { SERVICE_DURATION_MINUTES } from './serviceRules'
import { POINT_RULES } from './loyaltyCalculations'

export const SETTINGS_STORAGE_KEY = 'hairsalon_v7_settings'

export const DEFAULT_SERVICE_TYPES = [
  'Corte',
  'Corte + barba',
  'Peinado',
  'Cepillado',
  'Coloración',
  'Tratamiento',
  'Otro',
]

export const buildCatalogEntry = (name, overrides = {}) => ({
  name,
  durationMinutes: SERVICE_DURATION_MINUTES[name] || 60,
  points: POINT_RULES[name] ?? 10,
  price: 0,
  active: true,
  audience: 'todos',
  priceMode: 'fijo',
  description: '',
  ...overrides,
})

export const DEFAULT_SETTINGS = {
  staff: [
    { name: 'Eberson', percentage: 100, isOwner: false, appliesBarberPromotion: false, active: true },
    { name: 'Nelly', percentage: 40, isOwner: false, appliesBarberPromotion: false, active: true },
    { name: 'Luz Marina', percentage: 100, isOwner: true, appliesBarberPromotion: false, active: true },
  ],
  serviceTypes: DEFAULT_SERVICE_TYPES,
  serviceCatalog: DEFAULT_SERVICE_TYPES.map((name) => buildCatalogEntry(name)),
}

// Nota visible en la tarjeta de liquidación, derivada de los datos.
export const buildStaffNote = (member, staff = []) => {
  if (member.isOwner) return 'Dueña (+ comisiones)'
  const owner = staff.find((item) => item.isOwner)
  const share = 100 - Number(member.percentage || 0)
  return `${share}% para ${owner ? owner.name.split(' ')[0] : 'el salón'}`
}

const withNotes = (staff) => staff.map((member) => ({ ...member, note: buildStaffNote(member, staff) }))

export const normalizeSettings = (value) => {
  const staff = Array.isArray(value?.staff) && value.staff.length ? value.staff : DEFAULT_SETTINGS.staff
  const catalog =
    Array.isArray(value?.serviceCatalog) && value.serviceCatalog.length
      ? value.serviceCatalog
      : Array.isArray(value?.serviceTypes) && value.serviceTypes.length
        ? value.serviceTypes.map((name) => buildCatalogEntry(name))
        : DEFAULT_SETTINGS.serviceCatalog
  const activeStaff = staff.map((member) => ({ active: true, ...member }))
  return {
    staff: withNotes(activeStaff),
    serviceCatalog: catalog,
    serviceTypes: catalog.filter((item) => item.active !== false).map((item) => item.name),
  }
}

// Supabase -> forma de la configuración usada por la interfaz.
// La promoción de barbería aplica a un único profesional (loyalty_promotion_rules).
export const settingsFromRemote = ({ staff = [], serviceTypes = [], promotionStaffId = null }) =>
  normalizeSettings({
    staff: staff.map((member) => ({
      id: member.id,
      name: member.name,
      role: member.role,
      percentage: Number(member.commission_percentage),
      isOwner: Boolean(member.is_owner),
      appliesBarberPromotion: member.id === promotionStaffId,
      active: member.active !== false,
      services: Array.isArray(member.service_types) ? member.service_types : [],
    })),
    serviceCatalog: serviceTypes.map((item) => ({
      name: item.name,
      durationMinutes: item.duration_minutes,
      points: item.points,
      price: Number(item.price) || 0,
      active: item.active !== false,
      sortOrder: item.sort_order,
      audience: item.audience || 'todos',
      priceMode: item.price_mode || 'fijo',
      description: item.description || '',
    })),
  })

export const validateSettings = ({ staff, serviceCatalog }) => {
  const names = staff.map((member) => member.name.trim().toLowerCase())
  if (staff.some((member) => member.name.trim().length < 2)) return 'Cada profesional necesita un nombre.'
  if (new Set(names).size !== names.length) return 'Hay profesionales con el mismo nombre.'
  if (staff.some((member) => !(member.percentage >= 0 && member.percentage <= 100)))
    return 'Los porcentajes deben estar entre 0 y 100.'
  if (!staff.some((member) => member.isOwner && member.active !== false))
    return 'Debe existir al menos una persona dueña activa.'
  if (serviceCatalog.some((item) => !(item.durationMinutes >= 15 && item.durationMinutes <= 480)))
    return 'La duración de cada servicio debe estar entre 15 y 480 minutos.'
  if (serviceCatalog.some((item) => !(item.points >= 0))) return 'Los puntos no pueden ser negativos.'
  return null
}

export const readSettings = (storage = window.localStorage) => {
  try {
    const value = JSON.parse(storage.getItem(SETTINGS_STORAGE_KEY) || 'null')
    return normalizeSettings(value)
  } catch (error) {
    console.error('No se pudo leer la configuración del salón.', error)
    return normalizeSettings(DEFAULT_SETTINGS)
  }
}
