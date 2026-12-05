import { describe, expect, it } from 'vitest'
import { calculateDailyCash, calculateStaffSettlement } from './settlementCalculations'

const today = new Date('2026-10-01T17:00:00.000Z')

describe('settlement calculations', () => {
  it('calculates total daily cash and separates payment methods', () => {
    const services = [
      { date: today.toISOString(), price: '25000', paymentMethod: 'Efectivo', staff: 'Jhon barber' },
      { date: today.toISOString(), price: 30000, paymentMethod: 'Nequi', staff: 'Nelly peluquera' },
      {
        date: '2026-09-30T17:00:00.000Z',
        price: 99999,
        paymentMethod: 'Efectivo',
        staff: 'Luz peluquera',
      },
    ]

    expect(calculateDailyCash(services, today)).toMatchObject({ total: 55000, cash: 25000, nequi: 30000 })
  })

  it('applies staff percentages and assigns the remainder to Luz Marina', () => {
    const services = [
      { date: today.toISOString(), price: 100000, paymentMethod: 'Efectivo', staff: 'Eberson' },
      { date: today.toISOString(), price: 80000, paymentMethod: 'Nequi', staff: 'Nelly' },
      { date: today.toISOString(), price: 50000, paymentMethod: 'Efectivo', staff: 'Luz Marina' },
    ]

    expect(calculateStaffSettlement(services, today)).toEqual([
      expect.objectContaining({ name: 'Eberson', total: 100000, commission: 100000, count: 1 }),
      expect.objectContaining({ name: 'Nelly', total: 80000, commission: 32000, count: 1 }),
      expect.objectContaining({ name: 'Luz Marina', total: 50000, commission: 98000, count: 1 }),
    ])
  })

  it('rounds commission results consistently for both payment methods', () => {
    const services = [
      { date: today.toISOString(), price: 101, paymentMethod: 'Efectivo', staff: 'Eberson' },
      { date: today.toISOString(), price: 101, paymentMethod: 'Nequi', staff: 'Nelly' },
    ]

    expect(calculateDailyCash(services, today).total).toBe(202)
    expect(calculateStaffSettlement(services, today).map((staff) => staff.commission)).toEqual([101, 40, 61])
  })

  it('uses custom staff percentages and owner settings', () => {
    const services = [{ date: today.toISOString(), price: 100000, paymentMethod: 'Efectivo', staff: 'Barbero' }]
    const staff = [
      { name: 'Barbero', percentage: 70, isOwner: false },
      { name: 'Dueña', percentage: 100, isOwner: true },
    ]
    expect(calculateStaffSettlement(services, today, staff)).toEqual([
      expect.objectContaining({ name: 'Barbero', commission: 70000 }),
      expect.objectContaining({ name: 'Dueña', commission: 30000 }),
    ])
  })

  it('uses Bogota midnight when assigning services to the daily cash report', () => {
    const services = [
      { date: '2026-10-01T04:30:00.000Z', price: 18000, paymentMethod: 'Efectivo', staff: 'Jhon barber' },
      { date: '2026-10-01T05:30:00.000Z', price: 23000, paymentMethod: 'Nequi', staff: 'Jhon barber' },
    ]

    expect(calculateDailyCash(services, new Date('2026-10-01T05:00:00.000Z'))).toMatchObject({
      total: 23000,
      nequi: 23000,
      cash: 0,
    })
  })
})
