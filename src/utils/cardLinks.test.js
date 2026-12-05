import { describe, expect, it } from 'vitest'
import { buildCardUrl, buildCheckinUrl, maskCardToken, parseCardScan } from './cardLinks'

const ORIGIN = 'https://hairstyle.example'
const TOKEN = 'qr_3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90'

describe('enlaces de tarjeta', () => {
  it('construye y vuelve a leer el enlace de una tarjeta', () => {
    const url = buildCardUrl(TOKEN, ORIGIN)
    expect(url).toBe(`${ORIGIN}/?tarjeta=${TOKEN}`)
    expect(parseCardScan(url, ORIGIN)).toEqual({ type: 'card', token: TOKEN })
  })

  it('acepta el token suelto de las tarjetas antiguas', () => {
    expect(parseCardScan(`  ${TOKEN}\n`, ORIGIN)).toEqual({ type: 'card', token: TOKEN })
  })

  it('reconoce el NFC y el QR de la barbería', () => {
    expect(parseCardScan(buildCheckinUrl('hs_abc123def', 'nfc', ORIGIN), ORIGIN)).toEqual({
      type: 'checkin',
      code: 'hs_abc123def',
      source: 'NFC',
    })
    expect(parseCardScan(buildCheckinUrl('hs_abc123def', 'qr', ORIGIN), ORIGIN).source).toBe('QR')
  })

  it('reconoce el enlace de registro', () => {
    expect(parseCardScan(`${ORIGIN}/?registro=1`, ORIGIN)).toEqual({ type: 'enroll' })
  })

  it('rechaza enlaces de otros sitios y códigos inválidos', () => {
    expect(parseCardScan(`https://otro.com/?tarjeta=${TOKEN}`, ORIGIN).type).toBe('invalid')
    expect(parseCardScan(`${ORIGIN}/?tarjeta=<script>`, ORIGIN).type).toBe('invalid')
    expect(parseCardScan('hola mundo', ORIGIN).type).toBe('invalid')
    expect(parseCardScan('', ORIGIN).type).toBe('invalid')
  })

  it('muestra solo los últimos 4 caracteres', () => {
    expect(maskCardToken(TOKEN)).toBe('••••\u00A08B90')
  })
})
