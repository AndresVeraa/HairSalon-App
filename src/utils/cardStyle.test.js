import { describe, expect, it } from 'vitest'
import { flameLevel, getCutStreak, getFinish } from './cardStyle'

const now = new Date(2026, 11, 5, 10)
const cut = (y, m, d, type = 'Corte') => ({ service_type: type, created_at: new Date(y, m, d, 15).toISOString() })

describe('racha de cortes', () => {
  it('sin cortes no hay racha', () => {
    expect(getCutStreak([], now)).toEqual({ streak: 0, daysLeft: 0, lost: false })
  })
  it('cuenta cortes seguidos dentro de 35 días e ignora otros servicios', () => {
    const history = [
      cut(2026, 11, 1),
      cut(2026, 10, 1, 'Corte + barba'),
      cut(2026, 9, 5),
      cut(2026, 7, 1),
      cut(2026, 11, 2, 'Cejas'),
    ]
    expect(getCutStreak(history, now)).toEqual({ streak: 3, daysLeft: 31, lost: false })
  })
  it('dos servicios el mismo día cuentan una vez', () => {
    expect(getCutStreak([cut(2026, 11, 1), cut(2026, 11, 1, 'Corte + barba')], now).streak).toBe(1)
  })
  it('se apaga si pasan más de 35 días', () => {
    expect(getCutStreak([cut(2026, 9, 1)], now)).toEqual({ streak: 0, daysLeft: 0, lost: true })
  })
  it('niveles de llama y acabado por defecto', () => {
    expect([0, 1, 3, 6].map(flameLevel)).toEqual([0, 1, 2, 3])
    expect(getFinish('nada').id).toBe('oro')
  })
})
