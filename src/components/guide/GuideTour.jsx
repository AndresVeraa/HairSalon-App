import { useCallback, useEffect, useLayoutEffect, useState } from 'react'

// Guía paso a paso sobre la pantalla real: ilumina cada parte marcada con
// data-guide y explica para qué sirve. Se puede omitir y se recuerda.
// Busca el elemento visible con ese data-guide (hay menús duplicados para
// celular y computador; uno de ellos está oculto).
const findTarget = (name) =>
  [...document.querySelectorAll(`[data-guide="${name}"]`)].find((element) => {
    const box = element.getBoundingClientRect()
    return box.width > 0 && box.height > 0
  }) || null

export default function GuideTour({ steps: allSteps, storageKey, onClose }) {
  const markDone = useCallback(() => {
    try {
      window.localStorage.setItem(storageKey, '1')
    } catch {
      /* sin almacenamiento */
    }
  }, [storageKey])
  const [steps, setSteps] = useState(null)
  // Se buscan los elementos cuando la pantalla ya está dibujada.
  useEffect(() => {
    const timer = window.setTimeout(() => setSteps(allSteps.filter((step) => findTarget(step.target))), 60)
    return () => window.clearTimeout(timer)
    // solo al abrir la guía
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [index, setIndex] = useState(0)
  const [rect, setRect] = useState(null)
  const step = steps?.[index]

  const close = useCallback(() => {
    markDone()
    onClose?.()
  }, [onClose, markDone])

  const measure = useCallback(() => {
    if (!step) return
    const element = findTarget(step.target)
    if (!element) return setRect(null)
    const box = element.getBoundingClientRect()
    setRect({ top: box.top, left: box.left, width: box.width, height: box.height })
  }, [step])

  useLayoutEffect(() => {
    if (!step) return undefined
    const element = findTarget(step.target)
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
      if (event.key === 'ArrowRight') setIndex((value) => Math.min(value + 1, (steps?.length || 1) - 1))
      if (event.key === 'ArrowLeft') setIndex((value) => Math.max(value - 1, 0))
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [measure, close, steps?.length])

  if (!steps) return null
  if (!step) {
    return null
  }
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
