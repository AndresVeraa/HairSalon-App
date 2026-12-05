import { describe, expect, it } from 'vitest'
import { calculateDateRangeStats, calculateMonthlyStats } from './statsCalculations'

describe('date range statistics', () => {
  const services = [
    { date: '2026-10-01T10:00:00.000Z', price: 18000 },
    { date: '2026-10-02T10:00:00.000Z', price: 23000 },
    { date: '2026-09-30T10:00:00.000Z', price: 50000 },
  ]

  it('includes both boundary dates and totals the selected services', () => {
    const result = calculateDateRangeStats(services, '2026-10-01', '2026-10-02')

    expect(result.filteredServices).toHaveLength(2)
    expect(result.income).toBe(41000)
    expect(result.dailyData).toEqual([
      { day: '2026-10-01', total: 18000 },
      { day: '2026-10-02', total: 23000 },
    ])
  })

  it('returns an empty report when the range is invalid', () => {
    expect(calculateDateRangeStats(services, '2026-10-03', '2026-10-01')).toMatchObject({
      filteredServices: [],
      income: 0,
      maxDaily: 1,
    })
  })

  it('groups service timestamps by the Bogota business date', () => {
    const boundaryServices = [
      { date: '2026-10-01T04:30:00.000Z', price: 18000 },
      { date: '2026-10-01T05:30:00.000Z', price: 23000 },
    ]

    expect(calculateDateRangeStats(boundaryServices, '2026-09-30', '2026-09-30')).toMatchObject({
      income: 18000,
      dailyData: [{ day: '2026-09-30', total: 18000 }],
    })
    expect(calculateMonthlyStats(boundaryServices, new Date('2026-10-01T05:00:00.000Z'))).toMatchObject({
      incomeMonthly: 23000,
      monthlyServices: [boundaryServices[1]],
    })
  })
})
