import { useRef, useState } from 'react'
import { Camera, Trash2 } from 'lucide-react'
import { squareJpeg } from '../../utils/imageResize'

const sectionTitle = 'text-[15px] font-extrabold text-[#f7f2ea]'

// Personalizar la tarjeta: foto propia (va en el reverso).
export default function CardDecorator({ photoUrl, onSavePhoto, onRemovePhoto }) {
  const [photoState, setPhotoState] = useState({})
  const fileRef = useRef(null)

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
    <div className="w-full max-w-sm rounded-2xl border border-[#e4c88a]/20 bg-[#1d1b18] p-4 text-left">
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
    </div>
  )
}
