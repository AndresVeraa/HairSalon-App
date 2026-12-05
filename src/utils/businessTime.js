export const BUSINESS_TIME_ZONE = 'America/Bogota'

export const getBusinessDateKey = (value = new Date()) => {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]))
  return `${values.year}-${values.month}-${values.day}`
}

export const getBusinessMonthStart = (value = new Date()) =>
  `${getBusinessDateKey(value).slice(0, 7)}-01`

export const dateAtBusinessNoon = (dateKey) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null
  const date = new Date(`${dateKey}T17:00:00Z`)
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== dateKey ? null : date
}

export const addBusinessDays = (dateKey, days) => {
  const date = dateAtBusinessNoon(dateKey)
  if (!date) return ''
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export const getBusinessWeekday = (dateKey) => {
  const date = dateAtBusinessNoon(dateKey)
  return date ? date.getUTCDay() : null
}
