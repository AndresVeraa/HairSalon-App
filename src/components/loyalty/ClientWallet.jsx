import { useMemo } from 'react'
import { Download, WalletCards } from 'lucide-react'

export default function ClientWallet({ customers, customerId, onCustomerChange }) {
  const customer = useMemo(
    () => customers.find((item) => item.customer_id === customerId) || customers[0],
    [customers, customerId],
  )

  const downloadWalletCard = () => {
    if (!customer) return
    const card = {
      type: 'HairStyleLoyaltyCard',
      issuer: 'Hair Style — Salón & Barbería',
      customer_id: customer.customer_id,
      name: customer.name,
      phone: customer.phone,
      points: customer.total_points,
      membership_tier: customer.membership_tier,
      qr_token: customer.nfc_qr_token,
    }
    const blob = new Blob([JSON.stringify(card, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `hair-style-wallet-${customer.customer_id}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  if (!customer) {
    return (
      <div className="rounded-[2.5rem] bg-[#121212] p-8 text-center text-[#f7f2ea]">
        <WalletCards className="mx-auto mb-4 text-[#e4c88a]" size={42} />
        <h2 className="text-2xl font-black">Tu Wallet Hair Style</h2>
        <p className="mt-2 text-sm text-[#a59e92]">Aún no existe una tarjeta de fidelidad.</p>
      </div>
    )
  }

  return (
    <section className="space-y-6">
      <div>
        <p className="text-xs font-black uppercase tracking-[0.2em] text-[#8b5e3c]">Área de cliente</p>
        <h2 className="mt-2 text-3xl font-black text-slate-800">Mi Wallet</h2>
        <p className="mt-1 text-sm text-slate-500">Tu tarjeta queda guardada localmente en este dispositivo.</p>
      </div>
      {customers.length > 1 && (
        <label className="block space-y-2 text-left">
          <span className="text-xs font-black uppercase tracking-widest text-slate-500">Seleccionar cliente demo</span>
          <select
            value={customer.customer_id}
            onChange={(event) => onCustomerChange(event.target.value)}
            className="w-full rounded-2xl bg-[#f7f2ea] px-5 py-4 font-bold"
          >
            {customers.map((item) => (
              <option key={item.customer_id} value={item.customer_id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="relative overflow-hidden rounded-[2.5rem] bg-[#121212] p-8 text-[#f7f2ea] shadow-2xl">
        <div className="absolute -right-16 -top-16 h-48 w-48 rounded-full border border-[#c9a15c]/40" />
        <div className="relative">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.25em] text-[#e4c88a]">Hair Style</p>
              <p className="mt-1 text-[10px] uppercase tracking-widest text-[#a59e92]">Salón &amp; Barbería</p>
            </div>
            <WalletCards className="text-[#c9a15c]" size={30} />
          </div>
          <h3 className="mt-12 text-3xl font-black">{customer.name}</h3>
          <div className="mt-6 flex items-end justify-between">
            <div>
              <p className="text-5xl font-black text-[#e4c88a]">{customer.total_points}</p>
              <p className="text-xs uppercase tracking-widest text-[#a59e92]">Puntos</p>
            </div>
            <div className="text-right">
              <p className="font-black text-[#e4c88a]">{customer.membership_tier}</p>
              <p className="mt-1 max-w-40 break-all text-[9px] text-[#a59e92]">{customer.nfc_qr_token}</p>
            </div>
          </div>
        </div>
      </div>
      <div className="rounded-3xl border border-[#c9a15c]/25 bg-[#f7f2ea] p-5">
        <p className="text-xs font-black uppercase tracking-widest text-[#8b5e3c]">Tus sellos</p>
        <div className="mt-3 flex items-center gap-2" aria-label={`${customer.promotion_visits || 0} de 4 sellos`}>
          {[0, 1, 2, 3].map((index) => (
            <span
              key={index}
              className={`h-10 w-10 rounded-full ${index < (customer.promotion_visits || 0) ? 'bg-[#c9a15c]' : 'border-2 border-dashed border-[#c9a15c]/50'}`}
            />
          ))}
          <span className="flex h-10 items-center rounded-full border-2 border-[#c9a15c] px-3 text-xs font-black text-[#8b5e3c]">50%</span>
        </div>
        <p className="mt-3 text-sm font-bold text-slate-700">
          {customer.promotion_used
            ? '¡Tu próximo corte sale a mitad de precio!'
            : `Te faltan ${4 - (customer.promotion_visits || 0)} corte(s) para que el siguiente salga a mitad de precio.`}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Cuentan Corte y Corte + barba con cualquier profesional. Tienes {customer.total_points || 0} puntos. Sellos y puntos vencen si pasas 6 meses sin venir.
        </p>
      </div>
      <button
        type="button"
        onClick={downloadWalletCard}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#c9a15c] px-5 py-4 font-black text-[#121212] transition hover:bg-[#e4c88a]"
      >
        <Download size={18} /> Descargar archivo JSON de la tarjeta
      </button>
      <p className="text-center text-xs text-slate-500">
        Esta acción descarga un archivo JSON portable con los datos visibles. No agrega la tarjeta a Apple Wallet ni Google Wallet.
        agregará con backend y credenciales del emisor.
      </p>
    </section>
  )
}
