import { useEffect, useRef, useState } from 'react'
import { CalendarCheck, Gift, Mail, QrCode, Scissors, Sparkles, Star } from 'lucide-react'
import BrandMark from '../brand/BrandMark'
import { markTourDone as markDone } from '../../utils/tour'

// Ilustración de cada paso: medallón dorado con un ícono y adornos de salón.
function Medallion({ children, orbit = [] }) {
  return (
    <div className="tour-medal" aria-hidden="true">
      <span className="tour-medal__ring" />
      <span className="tour-medal__core">{children}</span>
      {orbit.map((item, index) => {
        const OrbitIcon = item.Icon
        return (
          <span key={index} className={`tour-medal__orbit ${item.className}`}>
            <OrbitIcon size={18} />
          </span>
        )
      })}
    </div>
  )
}

const SLIDES = [
  {
    art: (
      <Medallion
        orbit={[
          { Icon: Scissors, className: 'tour-medal__orbit--a' },
          { Icon: Sparkles, className: 'tour-medal__orbit--b' },
        ]}
      >
        <BrandMark size={74} />
      </Medallion>
    ),
    kicker: 'Salón & Barbería · desde 1995',
    title: 'Bienvenido a Hair Style',
    text: 'Cortes, barba, color, cepillados y tratamientos. Esta app es tu tarjeta de cliente en el celular: tu Wallet.',
  },
  {
    art: (
      <Medallion orbit={[{ Icon: Sparkles, className: 'tour-medal__orbit--a' }]}>
        <Mail size={54} strokeWidth={1.5} />
      </Medallion>
    ),
    kicker: 'Paso único',
    title: 'Tu Wallet se crea una sola vez',
    text: 'Escribe tu nombre, celular y correo. Te llega un enlace: lo abres en este celular y tu Wallet queda guardada. Sin contraseñas.',
  },
  {
    art: (
      <Medallion
        orbit={[
          { Icon: Star, className: 'tour-medal__orbit--a' },
          { Icon: Gift, className: 'tour-medal__orbit--b' },
        ]}
      >
        <span className="tour-stamps">
          <i />
          <i />
          <i />
          <i />
          <b>50%</b>
        </span>
      </Medallion>
    ),
    kicker: 'Cada servicio suma',
    title: '4 sellos y tu 5.º corte a mitad',
    text: 'Cada corte te da un sello. Además ganas puntos que cambias por cejas, lavados, productos y más premios.',
  },
  {
    art: (
      <Medallion orbit={[{ Icon: CalendarCheck, className: 'tour-medal__orbit--a' }]}>
        <QrCode size={54} strokeWidth={1.5} />
      </Medallion>
    ),
    kicker: 'Agenda y llega',
    title: 'Pide tu cita y escanea al llegar',
    text: 'Elige profesional, servicio y hora desde aquí. Al llegar, escanea el QR del mostrador y tu barbero sabe que estás.',
  },
]

// Recorrido de bienvenida para clientes nuevos. Se puede omitir y se ve una vez.
export default function Onboarding({ onCreate, onLogin, onClose }) {
  const [index, setIndex] = useState(0)
  const touch = useRef(null)
  const last = index === SLIDES.length - 1
  const slide = SLIDES[index]

  const finish = (next) => {
    markDone()
    next?.()
  }

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'ArrowRight') setIndex((value) => Math.min(value + 1, SLIDES.length - 1))
      if (event.key === 'ArrowLeft') setIndex((value) => Math.max(value - 1, 0))
      if (event.key === 'Escape') finish(onClose)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // finish/onClose son estables para este recorrido
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div
      className="tour"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-title"
      onTouchStart={(event) => {
        touch.current = event.touches[0].clientX
      }}
      onTouchEnd={(event) => {
        if (touch.current == null) return
        const delta = event.changedTouches[0].clientX - touch.current
        if (delta < -50) setIndex((value) => Math.min(value + 1, SLIDES.length - 1))
        if (delta > 50) setIndex((value) => Math.max(value - 1, 0))
        touch.current = null
      }}
    >
      <span className="tour__pole" aria-hidden="true" />
      <div className="tour__top">
        <span className="text-xs font-bold text-[#b9ae9c]">
          {index + 1} de {SLIDES.length}
        </span>
        <button type="button" onClick={() => finish(onClose)} className="tour__skip">
          Omitir
        </button>
      </div>

      <div key={index} className="tour__slide">
        {slide.art}
        <p className="tour__kicker">{slide.kicker}</p>
        <h2 id="tour-title" className="tour__title">
          {slide.title}
        </h2>
        <p className="tour__text">{slide.text}</p>
      </div>

      <div className="tour__bottom">
        <div className="tour__dots" role="tablist" aria-label="Pasos del recorrido">
          {SLIDES.map((item, dot) => (
            <button
              key={item.title}
              type="button"
              role="tab"
              aria-selected={dot === index}
              aria-label={`Paso ${dot + 1}`}
              onClick={() => setIndex(dot)}
              className={dot === index ? 'is-on' : ''}
            />
          ))}
        </div>
        {last ? (
          <div className="space-y-3">
            <button type="button" onClick={() => finish(onCreate)} className="tour__primary">
              Crear mi Wallet
            </button>
            <button type="button" onClick={() => finish(onLogin)} className="tour__secondary">
              Ya tengo Wallet: entrar con mi correo
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setIndex(index + 1)} className="tour__primary">
            Siguiente
          </button>
        )}
      </div>
    </div>
  )
}
