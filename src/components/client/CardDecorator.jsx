import { useRef, useState } from 'react'
import { Camera, Trash2, X } from 'lucide-react'
import CardPin from './CardPin'
import { MAX_PINS, PIN_COLORS, PIN_SHAPES } from '../../utils/cardPins'
import { squareJpeg } from '../../utils/imageResize'

const sectionTitle = 'text-[15px] font-extrabold text-[#f7f2ea]'

// Personalizar la tarjeta: foto propia y pines brillantes (hasta 4).
export default function CardDecorator({ pins, onChangePins, photoUrl, onSavePhoto, onRemovePhoto }) {
  const [tone, setTone] = useState('oro')
  const [selected, setSelected] = useState(null)
  const [photoState, setPhotoState] = useState({})
  const [pinError, setPinError] = useState('')
  const fileRef = useRef(null)

  const savePins = async (next) => {
    setPinError('')
    try {
      await onChangePins(next)
    } catch (error) {
      setPinError(error.message || 'No se pudieron guardar los pines.')
    }
  }

  const addPin = (shape) => {
    if (pins.length >= MAX_PINS) {
      setPinError(`Ya tienes ${MAX_PINS} pines. Quita uno para poner otro.`)
      return
    }
    setSelected(pins.length)
    savePins([...pins, { s: shape, c: tone }])
  }

  const chooseTone = (id) => {
    setTone(id)
    if (selected != null && pins[selected]) {
      savePins(pins.map((pin, index) => (index === selected ? { ...pin, c: id } : pin)))
    }
  }

  const removePin = (index) => {
    setSelected(null)
    savePins(pins.filter((_, position) => position !== index))
  }

  const pickPhoto = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setPhotoState({ busy: true })
    try {
      const blob = await squareJpeg(file)
      await onSavePhoto(blob)
      setPhotoState({ done: 'Listo, tu foto quedó en el reverso de la tarjeta.' })
    } catch (error) {
      setPhotoState({ error: error.message || 'No se pudo subir la foto.' })
    }
  }

  return (
    <div className="w-full max-w-sm space-y-5 rounded-2xl border border-[#e4c88a]/20 bg-[#1d1b18] p-4 text-left">
      <section aria-label="Tu foto">
        <p className={sectionTitle}>Tu foto</p>
        <p className="mt-0.5 text-[13px] text-[#b9ae9c]">Va en el reverso, junto a tu nombre. Solo tú la ves.</p>
        <div className="mt-3 flex items-center gap-3">
          <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-[#e4c88a]/60 bg-[#121212]">
            {photoUrl ? (
              <img src={photoUrl} alt="Tu foto" className="h-full w-full object-cover" />
            ) : (
              <Camera size={22} className="text-[#8a8173]" aria-hidden="true" />
            )}
          </span>
          <button
            type="button"
            disabled={photoState.busy}
            onClick={() => fileRef.current?.click()}
            className="flex min-h-11 items-center gap-2 rounded-xl bg-[#e4c88a] px-4 text-sm font-extrabold text-[#121212] disabled:opacity-60"
          >
            <Camera size={16} aria-hidden="true" />
            {photoState.busy ? 'Subiendo…' : photoUrl ? 'Cambiar foto' : 'Poner mi foto'}
          </button>
          {photoUrl && !photoState.busy && (
            <button
              type="button"
              onClick={async () => {
                setPhotoState({ busy: true })
                try {
                  await onRemovePhoto()
                  setPhotoState({})
                } catch (error) {
                  setPhotoState({ error: error.message })
                }
              }}
              aria-label="Quitar mi foto"
              className="grid h-11 w-11 place-items-center rounded-xl border border-white/15 text-[#b9ae9c]"
            >
              <Trash2 size={17} />
            </button>
          )}
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickPhoto} />
        </div>
        {(photoState.error || photoState.done) && (
          <p
            role={photoState.error ? 'alert' : 'status'}
            className={`mt-2 text-[13px] font-bold ${photoState.error ? 'text-[#f0a493]' : 'text-[#a9d18e]'}`}
          >
            {photoState.error || photoState.done}
          </p>
        )}
      </section>

      <section aria-label="Pines">
        <p className={sectionTitle}>
          Pines{' '}
          <span className="font-bold text-[#b9ae9c]">
            ({pins.length} de {MAX_PINS})
          </span>
        </p>
        <p className="mt-0.5 text-[13px] text-[#b9ae9c]">Elige un color y toca un pin para ponerlo en tu tarjeta.</p>

        <div role="radiogroup" aria-label="Color del pin" className="mt-3 flex flex-wrap gap-2">
          {PIN_COLORS.map((item) => (
            <button
              type="button"
              role="radio"
              aria-checked={tone === item.id}
              aria-label={item.label}
              key={item.id}
              onClick={() => chooseTone(item.id)}
              className={`h-9 w-9 rounded-full border-2 transition ${tone === item.id ? 'scale-110 border-[#f7f2ea]' : 'border-transparent'}`}
              style={{ background: `linear-gradient(135deg, ${item.light}, ${item.base})` }}
            />
          ))}
        </div>

        <div className="mt-3 grid grid-cols-5 gap-2">
          {PIN_SHAPES.map((item) => (
            <button
              type="button"
              key={item.id}
              onClick={() => addPin(item.id)}
              aria-label={`Poner pin ${item.label}`}
              className="flex flex-col items-center gap-1 rounded-xl bg-white/5 py-2 text-[10px] font-bold text-[#cfc6b8] transition active:scale-95"
            >
              <CardPin shape={item.id} color={tone} size={30} animate={false} />
              {item.label}
            </button>
          ))}
        </div>

        {pins.length > 0 && (
          <div className="mt-4">
            <p className="text-[13px] font-bold text-[#cfc6b8]">
              En tu tarjeta {selected != null && pins[selected] ? '· toca un color para cambiar el elegido' : ''}
            </p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {pins.map((pin, index) => {
                const label = PIN_SHAPES.find((item) => item.id === pin.s)?.label || 'Pin'
                return (
                  <li
                    key={`${pin.s}-${index}`}
                    className={`flex items-center gap-1 rounded-full border py-1 pl-1 pr-1 ${selected === index ? 'border-[#e4c88a]' : 'border-white/10'}`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelected(selected === index ? null : index)}
                      aria-pressed={selected === index}
                      aria-label={`Elegir ${label} para cambiarle el color`}
                      className="grid h-9 w-9 place-items-center"
                    >
                      <CardPin shape={pin.s} color={pin.c} size={28} animate={false} />
                    </button>
                    <button
                      type="button"
                      onClick={() => removePin(index)}
                      aria-label={`Quitar ${label}`}
                      className="grid h-9 w-9 place-items-center rounded-full text-[#b9ae9c] hover:bg-white/10"
                    >
                      <X size={16} />
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
        {pinError && (
          <p role="alert" className="mt-2 text-[13px] font-bold text-[#f0a493]">
            {pinError}
          </p>
        )}
      </section>
    </div>
  )
}
