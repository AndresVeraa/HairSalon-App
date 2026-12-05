import { useCallback, useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Download, Nfc, RefreshCw } from 'lucide-react'
import { isSupabaseConfigured } from '../../lib/supabaseClient'
import { getCheckinCode, listTodayVisits, rotateCheckinCode } from '../../services/loyaltyService'
import { buildCheckinUrl } from '../../utils/cardLinks'
import { getBusinessDateKey } from '../../utils/businessTime'

// NFC y QR fijos de la barbería. Quien los escanea entra (o crea su tarjeta)
// y queda registrada su visita del día, máximo una por cliente y por día.
export default function PublicEnrollmentCard() {
  const [code, setCode] = useState('')
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [visits, setVisits] = useState([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const loadVisits = useCallback(async () => {
    try {
      setVisits(await listTodayVisits(getBusinessDateKey()))
    } catch (error) {
      setMessage(error.message)
    }
  }, [])

  useEffect(() => {
    if (!isSupabaseConfigured) return
    getCheckinCode()
      .then(setCode)
      .catch((error) => setMessage(error.message))
    loadVisits()
  }, [loadVisits])

  useEffect(() => {
    if (!code) return
    QRCode.toDataURL(buildCheckinUrl(code, 'qr'), { width: 420, margin: 2, errorCorrectionLevel: 'M' })
      .then(setQrDataUrl)
      .catch((error) => setMessage(error.message))
  }, [code])

  if (!isSupabaseConfigured) {
    return (
      <section className="mt-8 rounded-3xl border border-[#c9a15c]/30 bg-white p-6 text-left">
        <h2 className="text-2xl font-black text-[#121212]">NFC y QR de la barbería</h2>
        <p className="mt-2 text-sm text-[#5a534a]">
          Disponible al conectar Supabase. En modo demo no se registran visitas.
        </p>
      </section>
    )
  }

  const downloadQr = () => {
    const link = document.createElement('a')
    link.href = qrDataUrl
    link.download = 'hair-style-qr-visitas.png'
    link.click()
  }

  const writeNfc = async () => {
    if (!('NDEFReader' in window)) {
      setMessage(
        'Para grabar la etiqueta abre esta página en Chrome para Android. También puedes grabarla con una app NFC usando el enlace de abajo.',
      )
      return
    }
    try {
      setMessage('Acerca la etiqueta NFC al teléfono…')
      await new window.NDEFReader().write({ records: [{ recordType: 'url', data: buildCheckinUrl(code, 'nfc') }] })
      setMessage('Etiqueta NFC grabada. Al acercar un teléfono se abrirá la app y se registrará la visita.')
    } catch (error) {
      setMessage(`No se pudo grabar la etiqueta: ${error.message}`)
    }
  }

  const rotate = async () => {
    if (
      !window.confirm(
        'El QR y la etiqueta NFC actuales dejarán de funcionar. Tendrás que imprimir y grabar los nuevos. ¿Continuar?',
      )
    )
      return
    setBusy(true)
    try {
      setCode(await rotateCheckinCode())
      setMessage('Código cambiado. Descarga el QR nuevo y vuelve a grabar la etiqueta NFC.')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-8 grid gap-6 rounded-3xl border border-[#c9a15c]/30 bg-white p-6 text-left md:grid-cols-[auto_1fr]">
      <div className="text-center">
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt="QR de la barbería para registrar visitas"
            className="mx-auto h-52 w-52 rounded-xl"
          />
        ) : (
          <div className="mx-auto h-52 w-52 rounded-xl bg-[#f7f2ea]" />
        )}
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={downloadQr}
            disabled={!qrDataUrl}
            className="flex items-center gap-2 rounded-xl bg-[#121212] px-3 py-2 text-sm font-semibold text-[#f7f2ea] disabled:opacity-50"
          >
            <Download size={16} /> Descargar QR
          </button>
          <button
            type="button"
            onClick={writeNfc}
            disabled={!code}
            className="flex items-center gap-2 rounded-xl border border-[#121212]/20 px-3 py-2 text-sm font-semibold disabled:opacity-50"
          >
            <Nfc size={16} /> Grabar NFC
          </button>
        </div>
      </div>
      <div>
        <h2 className="text-2xl font-black text-[#121212]">NFC y QR de la barbería</h2>
        <p className="mt-2 text-sm leading-relaxed text-[#5a534a]">
          Pon la etiqueta NFC y el QR impreso en recepción. Cada cliente que los escanee registra su visita del día en
          su Wallet (una por día). Si aún no tiene cuenta, la app le pide crear su tarjeta primero. Los puntos se suman
          cuando registras el servicio cobrado.
        </p>
        {code && <p className="mt-3 break-all text-xs text-slate-400">{buildCheckinUrl(code, 'qr')}</p>}
        <div className="mt-5 flex items-center justify-between">
          <h3 className="text-lg font-black text-[#121212]">Visitas de hoy ({visits.length})</h3>
          <button type="button" onClick={loadVisits} className="text-sm font-semibold text-[#8b5e3c] hover:underline">
            Actualizar
          </button>
        </div>
        {visits.length ? (
          <ul className="mt-2 divide-y divide-[#121212]/10">
            {visits.map((visit) => (
              <li key={visit.id} className="flex justify-between py-2 text-sm">
                <span className="font-semibold">{visit.customers?.name || 'Cliente'}</span>
                <span className="text-[#5a534a]">
                  {new Date(visit.created_at).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })} ·{' '}
                  {visit.source}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-[#5a534a]">Todavía nadie ha registrado su visita hoy.</p>
        )}
        <button
          type="button"
          onClick={rotate}
          disabled={busy || !code}
          className="mt-5 flex items-center gap-2 text-sm font-semibold text-[#8a2a1b] hover:underline disabled:opacity-50"
        >
          <RefreshCw size={15} /> Cambiar el código (si alguien compartió el enlace)
        </button>
        {message && (
          <p role="status" className="mt-3 rounded-xl bg-[#f3ead9] px-3 py-2 text-sm text-[#5a3a20]">
            {message}
          </p>
        )}
      </div>
    </section>
  )
}
