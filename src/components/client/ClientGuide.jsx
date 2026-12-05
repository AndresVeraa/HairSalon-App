import { useCallback, useEffect, useLayoutEffect, useState } from 'react'

// Guía paso a paso sobre la pantalla real del cliente: ilumina cada parte
// (marcada con data-guide) y explica para qué sirve. Se puede omitir.
const STEPS = [
  {
    target: 'card',
    title: 'Tu tarjeta',
    text: 'Aquí ves tus sellos: cada corte suma uno y con 4 el siguiente sale a mitad de precio. Tócala para girarla: atrás está tu nombre, tu QR personal, tus cortes y tus puntos.',
  },
  {
    target: 'personalize',
    title: 'Hazla tuya',
    text: 'Cambia el color de tu tarjeta y agrega tu alias: así te saludamos en el salón.',
  },
  {
    target: 'streak',
    title: 'Tu racha',
    text: 'Si vuelves a cortarte antes de 35 días, la llama crece. Te avisamos cuando esté por apagarse.',
  },
  {
    target: 'book',
    title: 'Agenda tu cita',
    text: 'Elige quién te atiende, el servicio y una hora libre. El salón la confirma y te llega un aviso.',
  },
  {
    target: 'scan',
    title: 'Al llegar al salón',
    text: 'Toca aquí y escanea el QR del mostrador. Tu barbero sabe que llegaste y, si te toca, se aplica tu 50%.',
  },
  {
    target: 'points',
    title: 'Tus puntos',
    text: 'Ganas puntos en cada servicio. Desde 40 puntos los cambias por descuentos, cejas, lavados o productos.',
  },
  {
    target: 'tabs',
    title: 'Todo en un toque',
    text: 'Tarjeta, Agendar, Premios para canjear tus puntos e Historial con todos tus servicios.',
  },
  {
    target: 'appointments',
    title: 'Tus citas',
    text: 'Aquí ves tus citas. Puedes pedir cancelarlas o aceptar otra hora si el salón te la propone.',
  },
  {
    target: 'bell',
    title: 'Avisos',
    text: 'La campana te muestra cuando el salón confirma, cambia o cancela tu cita.',
  },
]

const GUIDE_KEY = 'hairstyle_client_guide_done'
const markDone = () => {
  try {
    window.localStorage.setItem(GUIDE_KEY, '1')
  } catch {
    /* sin almacenamiento */
  }
}

export default function ClientGuide({ onClose }) {
  const [steps] = useState(() => STEPS.filter((step) => document.querySelector(`[data-guide="${step.target}"]`)))
  const [index, setIndex] = useState(0)
  const [rect, setRect] = useState(null)
  const step = steps[index]

  const close = useCallback(() => {
    markDone()
    onClose?.()
  }, [onClose])

  const measure = useCallback(() => {
    if (!step) return
    const element = document.querySelector(`[data-guide="${step.target}"]`)
    if (!element) return setRect(null)
    const box = element.getBoundingClientRect()
    setRect({ top: box.top, left: box.left, width: box.width, height: box.height })
  }, [step])

  useLayoutEffect(() => {
    if (!step) return undefined
    const element = document.querySelector(`[data-guide="${step.target}"]`)
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    element?.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
    measure()
    const timer = window.setTimeout(measure, 420)
    return () => window.clearTimeout(timer)
  }, [step, measure])

  useEffect(() => {
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    const onKey = (event) => {
      if (event.key === 'Escape') close()
      if (event.key === 'ArrowRight') setIndex((value) => Math.min(value + 1, steps.length - 1))
      if (event.key === 'ArrowLeft') setIndex((value) => Math.max(value - 1, 0))
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [measure, close, steps.length])

  if (!step) return null
  const pad = 8
  const viewportH = window.innerHeight
  const hole = rect && {
    top: rect.top - pad,
    left: rect.left - pad,
    width: rect.width + pad * 2,
    height: rect.height + pad * 2,
  }
  // La tarjeta de texto va debajo del elemento si cabe; si no, arriba.
  const below = !hole || hole.top + hole.height + 290 < viewportH
  const tipStyle = hole
    ? below
      ? { top: Math.max(12, Math.min(hole.top + hole.height + 12, viewportH - 290)) }
      : { bottom: Math.max(viewportH - hole.top + 12, 12) }
    : { top: '40%' }
  const last = index === steps.length - 1

  return (
    <div className="guide" role="dialog" aria-modal="true" aria-labelledby="guide-title">
      {hole ? <div className="guide__hole" style={hole} /> : <div className="guide__shade" />}
      <div className="guide__tip" style={tipStyle}>
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-bold text-[#8b5e3c]">
            Paso {index + 1} de {steps.length}
          </span>
          <button type="button" onClick={close} className="min-h-11 px-2 text-sm font-bold text-[#5a534a] underline">
            Omitir guía
          </button>
        </div>
        <h2 id="guide-title" className="font-serif text-2xl font-bold italic leading-tight text-[#121212]">
          {step.title}
        </h2>
        <p className="mt-1.5 text-[15px] leading-relaxed text-[#3d3730]">{step.text}</p>
        <div className="mt-4 flex gap-2">
          {index > 0 && (
            <button
              type="button"
              onClick={() => setIndex(index - 1)}
              className="h-12 flex-1 rounded-xl border border-[#121212]/15 font-bold text-[#121212]"
            >
              Atrás
            </button>
          )}
          <button
            type="button"
            onClick={() => (last ? close() : setIndex(index + 1))}
            className="h-12 flex-[2] rounded-xl bg-[#121212] font-extrabold text-[#e4c88a]"
          >
            {last ? '¡Listo, a usarla!' : 'Siguiente'}
          </button>
        </div>
      </div>
    </div>
  )
}
