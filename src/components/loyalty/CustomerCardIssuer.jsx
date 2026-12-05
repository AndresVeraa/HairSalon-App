import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Copy, Download, Nfc } from 'lucide-react'
import { replaceCustomerCard } from '../../services/loyaltyService'
import { buildCardUrl } from '../../utils/cardLinks'

export default function CustomerCardIssuer({ customer, onCustomerUpdated }) {
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [message, setMessage] = useState('')
  const [replacementReason, setReplacementReason] = useState('')
  // El QR y el NFC llevan un enlace: al escanearlo con la cámara del teléfono
  // se abre la app con la tarjeta ya reconocida.
  const cardUrl = buildCardUrl(customer.nfc_qr_token)

  useEffect(() => {
    let active = true
    QRCode.toDataURL(cardUrl, { width: 360, margin: 2, errorCorrectionLevel: 'M' })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl)
      })
      .catch((error) => setMessage(error.message))
    return () => {
      active = false
    }
  }, [cardUrl])

  const downloadQr = () => {
    if (!qrDataUrl) return
    const link = document.createElement('a')
    link.href = qrDataUrl
    link.download = `hair-style-qr-${customer.customer_id}.png`
    link.click()
  }

  const copyToken = async () => {
    try {
      await navigator.clipboard.writeText(cardUrl)
      setMessage('Enlace de la tarjeta copiado.')
    } catch (error) {
      setMessage(`No se pudo copiar el enlace: ${error.message}`)
    }
  }

  const writeNfc = async () => {
    if (!('NDEFReader' in window)) {
      setMessage('Este navegador no permite escribir NFC. Descarga el QR o usa una aplicación NFC compatible.')
      return
    }

    try {
      const writer = new window.NDEFReader()
      await writer.write({ records: [{ recordType: 'url', data: cardUrl }] })
      setMessage('Tarjeta grabada en la etiqueta NFC. Al acercarla, el teléfono abrirá la app.')
    } catch (error) {
      setMessage(`No se pudo escribir la etiqueta NFC: ${error.message}`)
    }
  }

  const replaceCard = async () => {
    if (!replacementReason.trim()) {
      setMessage('Escribe una razón auditada para reemplazar la tarjeta.')
      return
    }
    try {
      const newToken = `qr_${crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`}`
      const updated = await replaceCustomerCard({
        customerId: customer.customer_id,
        oldToken: customer.nfc_qr_token,
        newToken,
        reason: replacementReason,
      })
      await onCustomerUpdated?.(updated.id)
      setReplacementReason('')
      setMessage(`Tarjeta reemplazada preservando el cliente ${updated.name}.`)
    } catch (error) {
      setMessage(error.message)
    }
  }

  return (
    <div className="mt-6 rounded-3xl border border-[#c9a15c]/30 bg-[#f7f2ea] p-5 text-center">
      <p className="text-xs font-black uppercase tracking-[0.2em] text-[#8b5e3c]">Emisión de tarjeta</p>
      {qrDataUrl && (
        <img
          src={qrDataUrl}
          alt={`Código QR de ${customer.name}`}
          className="mx-auto mt-4 h-56 w-56 rounded-xl bg-white p-2"
        />
      )}
      <p className="mt-4 break-all rounded-xl bg-white p-3 text-xs font-bold text-slate-500">{customer.nfc_qr_token}</p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={downloadQr}
          className="flex items-center gap-2 rounded-xl bg-[#121212] px-3 py-2 text-xs font-black uppercase text-[#e4c88a]"
        >
          <Download size={15} /> Descargar QR
        </button>
        <button
          type="button"
          onClick={copyToken}
          className="flex items-center gap-2 rounded-xl border border-[#c9a15c]/50 px-3 py-2 text-xs font-black uppercase text-[#8b5e3c]"
        >
          <Copy size={15} /> Copiar token
        </button>
        <button
          type="button"
          onClick={writeNfc}
          className="flex items-center gap-2 rounded-xl border border-[#c9a15c]/50 px-3 py-2 text-xs font-black uppercase text-[#8b5e3c]"
        >
          <Nfc size={15} /> Escribir NFC
        </button>
      </div>
      <div className="mt-4 grid gap-2">
        <input
          value={replacementReason}
          onChange={(event) => setReplacementReason(event.target.value)}
          placeholder="Razón del reemplazo de tarjeta"
          className="rounded-xl bg-white px-3 py-3 text-sm font-bold"
        />
        <button type="button" onClick={replaceCard} className="rounded-xl border border-red-200 px-3 py-2 text-xs font-black text-red-700">
          Reemplazar tarjeta auditada
        </button>
      </div>
      {message && <p className="mt-3 text-xs font-bold text-[#8b5e3c]">{message}</p>}
      <p className="mt-4 text-xs text-slate-500">
        Imprime el QR para entregarlo al cliente. Para NFC necesitas una etiqueta NTAG compatible y un teléfono Android
        con navegador compatible.
      </p>
    </div>
  )
}
