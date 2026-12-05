import { BUSINESS_TIME_ZONE, dateAtBusinessNoon, getBusinessDateKey } from './businessTime'

export const calculateMonthlyStats = (services, date = new Date()) => {
  const monthKey = getBusinessDateKey(date).slice(0, 7)
  const [year, month] = monthKey.split('-').map(Number)
  const monthlyServices = services.filter((service) => getBusinessDateKey(service.date).startsWith(monthKey))
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const dailyData = Array.from({ length: daysInMonth }, (_, index) => {
    const day = index + 1
    const dateKey = `${monthKey}-${String(day).padStart(2, '0')}`
    const total = monthlyServices
      .filter((service) => getBusinessDateKey(service.date) === dateKey)
      .reduce((sum, service) => sum + Math.round(Number.parseFloat(service.price || 0)), 0)
    return { day, total }
  })

  return {
    monthlyServices,
    dailyData,
    incomeMonthly: monthlyServices.reduce((sum, service) => sum + Math.round(Number.parseFloat(service.price || 0)), 0),
    maxDaily: Math.max(...dailyData.map((item) => item.total), 1),
    monthName: dateAtBusinessNoon(`${monthKey}-01`).toLocaleString('es-ES', {
      month: 'long',
      timeZone: BUSINESS_TIME_ZONE,
    }),
  }
}

export const calculateDateRangeStats = (services, startDate, endDate) => {
  if (!dateAtBusinessNoon(startDate) || !dateAtBusinessNoon(endDate) || startDate > endDate) {
    return { filteredServices: [], income: 0, dailyData: [], maxDaily: 1 }
  }

  const filteredServices = services.filter((service) => {
    const serviceDate = getBusinessDateKey(service.date)
    return serviceDate >= startDate && serviceDate <= endDate
  })
  const dailyData = []
  for (const service of filteredServices) {
    const day = getBusinessDateKey(service.date)
    const existing = dailyData.find((item) => item.day === day)
    const total = Math.round(Number.parseFloat(service.price || 0))
    if (existing) existing.total += total
    else dailyData.push({ day, total })
  }
  dailyData.sort((first, second) => first.day.localeCompare(second.day))

  return {
    filteredServices,
    income: filteredServices.reduce((sum, service) => sum + Math.round(Number.parseFloat(service.price || 0)), 0),
    dailyData,
    maxDaily: Math.max(...dailyData.map((item) => item.total), 1),
  }
}
