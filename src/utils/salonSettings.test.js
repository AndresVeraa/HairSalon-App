import { describe, expect, it } from 'vitest'
import { normalizeSettings, settingsFromRemote, validateSettings } from './salonSettings'
import { getServiceDurationMinutes } from './serviceRules'

describe('configuración del salón', () => {
  it('convierte el personal, la promoción y el catálogo de Supabase', () => {
    const settings = settingsFromRemote({
      staff: [
        { id: 's1', name: 'Jhon barber', commission_percentage: '60.00', is_owner: false, active: true },
        { id: 's2', name: 'Luz peluquera', commission_percentage: '100.00', is_owner: true, active: true },
      ],
      serviceTypes: [
        { name: 'Corte', duration_minutes: 60, points: 15, active: true },
        { name: 'Uñas', duration_minutes: 45, points: 10, active: false },
      ],
      promotionStaffId: 's1',
    })
    expect(settings.staff[0]).toMatchObject({
      id: 's1',
      percentage: 60,
      note: '40% para Luz',
      appliesBarberPromotion: true,
    })
    expect(settings.staff[1]).toMatchObject({ note: 'Dueña (+ comisiones)', appliesBarberPromotion: false })
    expect(settings.serviceTypes).toEqual(['Corte'])
  })

  it('acepta la configuración local antigua (solo nombres de servicio)', () => {
    const settings = normalizeSettings({ serviceTypes: ['Corte', 'Keratina'] })
    expect(settings.serviceCatalog.find((item) => item.name === 'Keratina').durationMinutes).toBe(180)
  })

  it('valida nombres repetidos y la persona dueña (los sellos no dependen de un profesional)', () => {
    const base = normalizeSettings(null)
    expect(validateSettings(base)).toBeNull()
    expect(
      validateSettings({ ...base, staff: [...base.staff, { ...base.staff[1], appliesBarberPromotion: false }] }),
    ).toMatch(/mismo nombre/)
    expect(validateSettings({ ...base, staff: base.staff.map((m) => ({ ...m, isOwner: false })) })).toMatch(/dueña/)
    expect(
      validateSettings({ ...base, staff: base.staff.map((m) => ({ ...m, appliesBarberPromotion: false })) }),
    ).toBeNull()
  })

  it('usa la duración del catálogo cuando existe', () => {
    expect(getServiceDurationMinutes('Uñas', [{ name: 'Uñas', durationMinutes: 45 }])).toBe(45)
    expect(getServiceDurationMinutes('Coloración')).toBe(180)
  })
})

describe('settingsFromRemote: precio y servicios por profesional', () => {
  it('lleva el precio del catálogo y los servicios de cada persona', () => {
    const result = settingsFromRemote({
      staff: [{ id: 's1', name: 'Eberson', commission_percentage: 100, is_owner: true, active: true, service_types: ['Corte'] }],
      serviceTypes: [{ name: 'Corte', duration_minutes: 45, points: 15, price: '20000', active: true, sort_order: 10 }],
      promotionStaffId: 's1',
    })
    expect(result.serviceCatalog[0].price).toBe(20000)
    expect(result.staff[0].services).toEqual(['Corte'])
  })
})
