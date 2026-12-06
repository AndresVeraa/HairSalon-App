// Pines de la tarjeta: forma + color de esmalte. Deben coincidir con
// public.set_my_card_pins (supabase/migrations/20261206120000_card_photo_pins.sql).
export const MAX_PINS = 4

export const PIN_SHAPES = [
  { id: 'tijeras', label: 'Tijeras' },
  { id: 'peine', label: 'Peine' },
  { id: 'navaja', label: 'Navaja' },
  { id: 'estrella', label: 'Estrella' },
  { id: 'corazon', label: 'Corazón' },
  { id: 'corona', label: 'Corona' },
  { id: 'rayo', label: 'Rayo' },
  { id: 'llama', label: 'Llama' },
  { id: 'diamante', label: 'Diamante' },
  { id: 'luna', label: 'Luna' },
]

export const PIN_COLORS = [
  { id: 'oro', label: 'Oro', base: '#d9a93f', light: '#ffe9a8', glow: '#f5c95b' },
  { id: 'plata', label: 'Plata', base: '#a9afb9', light: '#f4f6fa', glow: '#dfe6f2' },
  { id: 'rubi', label: 'Rubí', base: '#c0182f', light: '#ff8a96', glow: '#ff3b55' },
  { id: 'zafiro', label: 'Zafiro', base: '#1f4fc4', light: '#8fb2ff', glow: '#4d86ff' },
  { id: 'esmeralda', label: 'Esmeralda', base: '#0f8a5a', light: '#7ef0bd', glow: '#2fe39a' },
  { id: 'rosa', label: 'Rosa', base: '#e0569b', light: '#ffc1df', glow: '#ff7ab9' },
  { id: 'amatista', label: 'Amatista', base: '#7a3fc8', light: '#d2b2ff', glow: '#a875ff' },
  { id: 'onix', label: 'Ónix', base: '#1d1d1f', light: '#6b6b70', glow: '#c9a15c' },
]

const SHAPE_IDS = new Set(PIN_SHAPES.map((item) => item.id))
const COLOR_IDS = new Set(PIN_COLORS.map((item) => item.id))

export const pinColor = (id) => PIN_COLORS.find((item) => item.id === id) || PIN_COLORS[0]

// Limpia lo que venga de la base: solo pines conocidos y como máximo 4.
export const normalizePins = (value) =>
  (Array.isArray(value) ? value : [])
    .filter((pin) => pin && SHAPE_IDS.has(pin.s) && COLOR_IDS.has(pin.c))
    .slice(0, MAX_PINS)
    .map(({ s, c }) => ({ s, c }))

// Lugar de cada pin en el frente (porcentajes de la tarjeta e inclinación),
// en la franja libre entre el logo y los sellos.
export const PIN_SLOTS = [
  { left: 62, top: 47, rotate: -12 },
  { left: 75, top: 44, rotate: 9 },
  { left: 88, top: 48, rotate: -5 },
  { left: 49, top: 45, rotate: 14 },
]
