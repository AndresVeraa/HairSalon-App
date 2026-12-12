import { useState } from 'react'
import { Plus } from 'lucide-react'
import { buildCatalogEntry, buildStaffNote, validateSettings } from '../../utils/salonSettings'

const inputClass =
  'mt-1 w-full min-w-0 rounded-xl border border-[#e2d8c8] bg-[#f7f2ea] px-3 py-2.5 text-base font-bold outline-none focus:border-[#8b5e3c] focus:ring-2 focus:ring-[#c9a15c]/40'
const labelClass = 'text-xs font-bold text-[#5a534a]'
const toggleClass = 'flex min-h-11 items-center gap-2 rounded-xl px-1 text-sm font-bold'

const TABS = [
  ['equipo', 'Equipo'],
  ['servicios', 'Servicios'],
]

// Ajustes del salón: equipo (porcentajes, dueña, servicios de cada uno) y
// catálogo (precio, duración y puntos). Pensado primero para el celular.
export default function SettingsPanel({
  settings,
  onSave,
  saving = false,
  remote = false,
  extraTabs = [],
  accounts = {},
  onLinkAccount,
}) {
  const [tab, setTab] = useState('equipo')
  const [staff, setStaff] = useState(settings.staff)
  const [catalog, setCatalog] = useState(settings.serviceCatalog)
  const [newService, setNewService] = useState('')
  const [error, setError] = useState('')
  const [emails, setEmails] = useState(accounts)
  const [linkState, setLinkState] = useState({})

  const link = async (staffId) => {
    setLinkState((current) => ({ ...current, [staffId]: { busy: true } }))
    try {
      const saved = await onLinkAccount(staffId, emails[staffId] || '')
      setEmails((current) => ({ ...current, [staffId]: saved || '' }))
      setLinkState((current) => ({
        ...current,
        [staffId]: { ok: saved ? 'Cuenta vinculada.' : 'Cuenta desvinculada.' },
      }))
    } catch (linkError) {
      setLinkState((current) => ({ ...current, [staffId]: { error: linkError.message } }))
    }
  }

  const updateStaff = (index, changes) =>
    setStaff((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, ...changes } : item)))
  const updateService = (index, changes) =>
    setCatalog((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, ...changes } : item)))

  const addService = () => {
    const value = newService.trim()
    if (value && !catalog.some((item) => item.name.toLowerCase() === value.toLowerCase())) {
      setCatalog((current) => [...current, buildCatalogEntry(value)])
      setNewService('')
    }
  }

  const save = async (event) => {
    event.preventDefault()
    const next = {
      staff: staff.map((member) => ({ ...member, name: member.name.trim() })),
      serviceCatalog: catalog.map((item) => ({ ...item, name: item.name.trim() })),
    }
    const validationError = validateSettings(next)
    if (validationError) {
      setError(validationError)
      return
    }
    setError('')
    try {
      await onSave(next)
    } catch (saveError) {
      setError(saveError.message)
    }
  }

  const allTabs = [...TABS, ...extraTabs.map((item) => [item.id, item.label])]
  const activeCatalog = catalog.filter((item) => item.active !== false && item.name.trim())
  const editing = tab === 'equipo' || tab === 'servicios'

  return (
    <form onSubmit={save} className="space-y-5 text-left">
      <div>
        <h2 className="font-serif text-[32px] font-bold italic leading-tight">Ajustes</h2>
        <p className="mt-1 text-sm text-[#5a534a]">
          {remote
            ? 'Los cambios se aplican en todos los celulares del salón.'
            : 'Modo demo: se guarda solo en este navegador.'}
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Ajustes"
        className="grid gap-1 rounded-full border border-[#e2d8c8] bg-white p-1"
        style={{ gridTemplateColumns: `repeat(${allTabs.length}, minmax(0, 1fr))` }}
      >
        {allTabs.map(([id, label]) => (
          <button
            type="button"
            role="tab"
            key={id}
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-11 truncate rounded-full px-2 text-sm font-extrabold ${tab === id ? 'bg-[#121212] text-[#e4c88a]' : 'text-[#5a534a]'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'equipo' && (
        <section className="space-y-3" aria-label="Equipo">
          <p className="text-sm text-[#5a534a]">
            Desactiva a quien ya no trabaja: su historial se conserva. Sellos: cada 4 cortes pagados, el siguiente sale
            a mitad de precio con cualquier profesional; el descuento sale de quien hace el corte.
          </p>
          {staff.map((member, index) => (
            <div
              key={member.id || `nuevo-${index}`}
              className={`rounded-[20px] border border-[#e2d8c8] bg-white p-4 ${member.active === false ? 'opacity-60' : ''}`}
            >
              <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3">
                <label className={labelClass}>
                  Nombre
                  <input
                    value={member.name}
                    onChange={(event) => updateStaff(index, { name: event.target.value })}
                    className={inputClass}
                  />
                </label>
                <label className={labelClass}>
                  % que recibe
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    max="100"
                    value={member.percentage}
                    onChange={(event) => updateStaff(index, { percentage: Number(event.target.value) })}
                    className={inputClass}
                  />
                </label>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-4">
                <label className={toggleClass}>
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-[#121212]"
                    checked={Boolean(member.isOwner)}
                    onChange={(event) => updateStaff(index, { isOwner: event.target.checked })}
                  />
                  Dueña
                </label>
                <label className={toggleClass}>
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-[#121212]"
                    checked={member.active !== false}
                    onChange={(event) => updateStaff(index, { active: event.target.checked })}
                  />
                  Activo
                </label>
                {member.id ? (
                  <span className="text-xs text-[#5a534a]">{buildStaffNote(member, staff)}</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setStaff((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                    className="min-h-11 rounded-xl px-2 text-sm font-bold text-[#9a3412]"
                  >
                    Quitar
                  </button>
                )}
              </div>
              {member.id && onLinkAccount && (
                <div className="mt-2">
                  <label className={labelClass} htmlFor={`cuenta-${member.id}`}>
                    Correo con el que entra a la app
                  </label>
                  <div className="mt-1 flex gap-2">
                    <input
                      id={`cuenta-${member.id}`}
                      type="email"
                      inputMode="email"
                      autoComplete="off"
                      placeholder="correo@ejemplo.com"
                      value={emails[member.id] || ''}
                      onChange={(event) => setEmails((current) => ({ ...current, [member.id]: event.target.value }))}
                      className="h-11 w-full min-w-0 flex-1 rounded-xl border border-[#e2d8c8] bg-[#f7f2ea] px-3 text-base"
                    />
                    <button
                      type="button"
                      disabled={linkState[member.id]?.busy}
                      onClick={() => link(member.id)}
                      className="h-11 shrink-0 rounded-xl bg-[#121212] px-4 text-sm font-extrabold text-[#e4c88a] disabled:opacity-50"
                    >
                      {linkState[member.id]?.busy ? 'Guardando…' : 'Vincular'}
                    </button>
                  </div>
                  {linkState[member.id]?.ok && (
                    <p role="status" className="mt-1 text-xs font-bold text-[#3d5a1e]">
                      {linkState[member.id].ok}
                    </p>
                  )}
                  {linkState[member.id]?.error && (
                    <p role="alert" className="mt-1 text-xs font-bold text-red-700">
                      {linkState[member.id].error}
                    </p>
                  )}
                </div>
              )}
              <p className={`${labelClass} mt-2`}>Servicios que hace (ninguno marcado = todos)</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {activeCatalog.map((item) => {
                  const selected = (member.services || []).includes(item.name)
                  return (
                    <button
                      key={item.name}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        updateStaff(index, {
                          services: selected
                            ? (member.services || []).filter((name) => name !== item.name)
                            : [...(member.services || []), item.name],
                        })
                      }
                      className={`min-h-9 rounded-full px-3 text-sm font-bold transition ${selected ? 'bg-[#121212] text-[#e4c88a]' : 'bg-[#f3ede3] text-[#5a534a]'}`}
                    >
                      {item.name}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              setStaff((current) => [
                ...current,
                { name: '', percentage: 50, isOwner: false, appliesBarberPromotion: false, active: true, services: [] },
              ])
            }
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-[#cbbfa9] font-extrabold text-[#5a534a]"
          >
            <Plus size={18} aria-hidden="true" /> Agregar persona
          </button>
        </section>
      )}

      {tab === 'servicios' && (
        <section className="space-y-3" aria-label="Servicios">
          <p className="text-sm text-[#5a534a]">
            El precio se usa al cobrar; la duración bloquea la agenda y los puntos se suman al cobrar. «Se muestra
            primero a» solo ordena la lista del cliente: todos pueden pedir cualquier servicio.
          </p>
          {catalog.map((item, index) => (
            <div
              key={item.name || `servicio-${index}`}
              className={`rounded-[20px] border border-[#e2d8c8] bg-white p-4 ${item.active === false ? 'opacity-60' : ''}`}
            >
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 truncate text-base font-extrabold">{item.name}</p>
                <label className={toggleClass}>
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-[#121212]"
                    checked={item.active !== false}
                    onChange={(event) => updateService(index, { active: event.target.checked })}
                  />
                  Activo
                </label>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <label className={labelClass}>
                  Precio ($)
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    step="1000"
                    value={item.price ?? 0}
                    onChange={(event) => updateService(index, { price: Number(event.target.value) })}
                    className={inputClass}
                  />
                </label>
                <label className={labelClass}>
                  Minutos
                  <input
                    type="number"
                    inputMode="numeric"
                    min="15"
                    max="480"
                    step="15"
                    value={item.durationMinutes}
                    onChange={(event) => updateService(index, { durationMinutes: Number(event.target.value) })}
                    className={inputClass}
                  />
                </label>
                <label className={labelClass}>
                  Puntos
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    value={item.points}
                    onChange={(event) => updateService(index, { points: Number(event.target.value) })}
                    className={inputClass}
                  />
                </label>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className={labelClass}>
                  Se muestra primero a
                  <select
                    value={item.audience || 'todos'}
                    onChange={(event) => updateService(index, { audience: event.target.value })}
                    className={inputClass}
                  >
                    <option value="todos">Todos</option>
                    <option value="hombre">Hombres</option>
                    <option value="mujer">Mujeres</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 self-end rounded-xl bg-[#f7f2ea] px-3 py-3 text-sm font-bold">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-[#121212]"
                    checked={item.priceMode === 'segun_cabello'}
                    onChange={(event) =>
                      updateService(index, { priceMode: event.target.checked ? 'segun_cabello' : 'fijo' })
                    }
                  />
                  El precio depende del cabello
                </label>
              </div>
              <label className={`${labelClass} mt-2 block`}>
                Explicación corta para el cliente
                <input
                  value={item.description || ''}
                  maxLength={140}
                  onChange={(event) => updateService(index, { description: event.target.value })}
                  placeholder="Ej: Alisa y quita el frizz por varias semanas."
                  className={inputClass}
                />
              </label>
            </div>
          ))}
          <div className="flex gap-2">
            <label className="min-w-0 flex-1">
              <span className="sr-only">Nombre del nuevo servicio</span>
              <input
                value={newService}
                onChange={(event) => setNewService(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    addService()
                  }
                }}
                placeholder="Nuevo servicio"
                className="h-12 w-full min-w-0 rounded-xl border border-[#e2d8c8] bg-white px-4 text-base"
              />
            </label>
            <button
              type="button"
              onClick={addService}
              className="h-12 shrink-0 rounded-xl bg-[#121212] px-4 font-extrabold text-[#e4c88a]"
            >
              Agregar
            </button>
          </div>
        </section>
      )}

      {extraTabs.map((item) => tab === item.id && <div key={item.id}>{item.content}</div>)}

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">
          {error}
        </p>
      )}
      {editing && (
        <div className="sticky bottom-[5.5rem] z-10 lg:bottom-4">
          <button
            type="submit"
            disabled={saving}
            className="h-14 w-full rounded-2xl bg-[#121212] text-base font-extrabold text-[#e4c88a] shadow-xl disabled:opacity-50"
          >
            {saving ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </div>
      )}
    </form>
  )
}
