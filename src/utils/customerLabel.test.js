import { describe, expect, it } from 'vitest'
import { phoneTail, repeatedNames } from './customerLabel'

describe('distinguir clientes', () => {
  it('muestra los últimos 4 dígitos', () => {
    expect(phoneTail('300 111 2233')).toBe('••2233')
    expect(phoneTail('')).toBe('')
  })
  it('detecta nombres repetidos sin importar tildes', () => {
    const isRepeated = repeatedNames([{ name: 'Juan Pérez' }, { name: 'juan perez' }, { name: 'Ana' }])
    expect(isRepeated('Juan Pérez')).toBe(true)
    expect(isRepeated('Ana')).toBe(false)
  })
})
