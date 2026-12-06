import { useId } from 'react'
import { pinColor } from '../../utils/cardPins'

// Formas de los pines (caja 24 × 24). Las siluetas se rellenan de esmalte;
// las herramientas van dentro de una moneda esmaltada.
// Varias siluetas vienen de Lucide (licencia ISC).
const SILHOUETTES = {
  estrella: (p) => (
    <polygon
      points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"
      {...p}
    />
  ),
  corazon: (p) => (
    <path
      d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"
      {...p}
    />
  ),
  corona: (p) => <path d="M2 5l3 11h14l3-11-6 6-4-7-4 7-6-6zM5 18h14v2.5H5z" {...p} />,
  rayo: (p) => <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" {...p} />,
  llama: (p) => (
    <path
      d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"
      {...p}
    />
  ),
  diamante: (p) => <path d="M6 3h12l4 6-10 13L2 9Z" {...p} />,
  luna: (p) => <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" {...p} />,
}

const TOOLS = {
  tijeras: (
    <>
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M8.12 8.12 12 12M20 4 8.12 15.88M14.8 14.8 20 20" />
    </>
  ),
  peine: <path d="M4 7h16v3.5H4zM6 10.5V18M9 10.5V18M12 10.5V18M15 10.5V18M18 10.5V18" />,
  navaja: (
    <>
      <path d="M4 15 15.5 5.2a2.3 2.3 0 0 1 3.3 3.2L9.5 17Z" />
      <path d="M9.5 17l3.5 3.5" />
      <circle cx="9.5" cy="17" r="0.6" />
    </>
  ),
}

export default function CardPin({ shape, color, size = 30, animate = true, delay = 0, className = '', style }) {
  const uid = useId().replace(/:/g, '')
  const tone = pinColor(color)
  const enamel = `pin-e-${uid}`
  const shine = `pin-s-${uid}`
  const clip = `pin-c-${uid}`
  const isTool = Boolean(TOOLS[shape])
  const Shape = SILHOUETTES[shape] || SILHOUETTES.estrella
  const outline = (props) => (isTool ? <circle cx="12" cy="12" r="10.5" {...props} /> : Shape(props))

  return (
    <span
      className={`card-pin ${animate ? 'card-pin--glow' : ''} ${className}`}
      style={{ width: size, height: size, '--pin-glow': tone.glow, animationDelay: `${delay}s`, ...style }}
      aria-hidden="true"
    >
      <svg viewBox="-1.5 -1.5 27 27" width={size} height={size}>
        <defs>
          <linearGradient id={enamel} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={tone.light} />
            <stop offset="0.45" stopColor={tone.base} />
            <stop offset="1" stopColor={tone.base} stopOpacity="0.75" />
          </linearGradient>
          <linearGradient id={shine} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0.85" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <clipPath id={clip}>{outline({})}</clipPath>
        </defs>
        <g clipPath={`url(#${clip})`}>
          <rect x="-2" y="-2" width="28" height="28" fill={`url(#${enamel})`} />
          <rect x="-30" y="-6" width="9" height="36" fill={`url(#${shine})`} transform="rotate(24 12 12)">
            {animate && (
              <animate
                attributeName="x"
                values="-30;-30;34"
                keyTimes="0;0.55;1"
                dur="3.6s"
                begin={`${delay}s`}
                repeatCount="indefinite"
              />
            )}
          </rect>
        </g>
        {outline({ fill: 'none', stroke: '#f3d68f', strokeWidth: 1.4, strokeLinejoin: 'round' })}
        {isTool && (
          <g
            transform="translate(4.8 4.8) scale(0.6)"
            fill="none"
            stroke="#fff6dc"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {TOOLS[shape]}
          </g>
        )}
        {shape === 'diamante' && (
          <path
            d="M11 3 8 9l4 13 4-13-3-6M2 9h20"
            fill="none"
            stroke="#fff6dc"
            strokeOpacity="0.55"
            strokeWidth="0.9"
          />
        )}
      </svg>
    </span>
  )
}
