export const MONOGRAM_SRC = '/brand/hs-monogram.webp?v=2'

// Monograma HS del salón con un brillo que lo recorre como metal pulido.
export default function BrandMark({ size = 40, shine = true, className = '' }) {
  return (
    <span
      className={`brand-mark ${shine ? 'brand-mark--shine' : ''} ${className}`}
      style={{ height: size, width: Math.round(size * 1.13) }}
      aria-hidden="true"
    >
      <img src={MONOGRAM_SRC} alt="" draggable="false" />
    </span>
  )
}

// Logo para encabezados: monograma + nombre.
export function BrandLockup({ size = 34, textClass = 'text-2xl' }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <BrandMark size={size} />
      <span className={`whitespace-nowrap font-serif italic leading-none text-[#e4c88a] ${textClass}`}>Hair Style</span>
    </span>
  )
}
