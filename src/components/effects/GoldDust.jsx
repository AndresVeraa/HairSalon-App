import { useEffect, useRef } from 'react'

// Polvo dorado en canvas: miles de partículas que se juntan en una forma
// ("word" = la palabra Hair Style, "ring" = sello, "scatter" = cielo suelto),
// se alejan del dedo o del mouse y se mueven solas muy despacio.
// Respeta "reducir movimiento" y se pausa cuando no está en pantalla.

const COLORS = ['#e4c88a', '#c9a15c', '#f7f2ea', '#a87d3f']

function sampleWord(text, width, height, count) {
  const off = document.createElement('canvas')
  const scale = Math.min(1, 900 / width)
  off.width = Math.max(1, Math.round(width * scale))
  off.height = Math.max(1, Math.round(height * scale))
  const ctx = off.getContext('2d')
  let size = off.height / 2.4
  ctx.fillStyle = '#000'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `italic 700 ${size}px "Playfair Display", Georgia, serif`
  // Ajusta el tamaño para que la palabra quepa con margen.
  const measured = ctx.measureText(text).width
  if (measured > off.width * 0.84) {
    size *= (off.width * 0.84) / measured
    ctx.font = `italic 700 ${size}px "Playfair Display", Georgia, serif`
  }
  ctx.fillText(text, off.width / 2, off.height / 2)
  const data = ctx.getImageData(0, 0, off.width, off.height).data
  const filled = []
  for (let y = 0; y < off.height; y += 2) {
    for (let x = 0; x < off.width; x += 2) {
      if (data[(y * off.width + x) * 4 + 3] > 128) filled.push([x / scale, y / scale])
    }
  }
  if (!filled.length) return null
  return Array.from({ length: count }, () => filled[Math.floor(Math.random() * filled.length)])
}

function targetsFor(shape, width, height, count, text) {
  const cx = width / 2
  const cy = height / 2
  if (shape === 'word') {
    const points = sampleWord(text, width, height, count)
    if (points) return points.map(([x, y]) => [x + (Math.random() - 0.5) * 2, y + (Math.random() - 0.5) * 2])
  }
  if (shape === 'ring') {
    // Elipse que rodea el contenido (tarjeta o sello), con borde difuso.
    const rx = Math.min(width * 0.46, height * 0.9)
    const ry = height * 0.44
    return Array.from({ length: count }, () => {
      const angle = Math.random() * Math.PI * 2
      const spread = 1 + (Math.random() + Math.random() + Math.random() - 1.5) * 0.1
      return [cx + Math.cos(angle) * rx * spread, cy + Math.sin(angle) * ry * spread]
    })
  }
  return Array.from({ length: count }, () => [Math.random() * width, Math.random() * height])
}

export default function GoldDust({ shape = 'ring', text = 'Hair Style', density = 1, className = '' }) {
  const canvasRef = useRef(null)
  const stateRef = useRef({ shape, text })

  useEffect(() => {
    stateRef.current.shape = shape
    stateRef.current.text = text
    stateRef.current.retarget?.()
  }, [shape, text])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d')
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    let width = 0
    let height = 0
    let particles = []
    let frame = 0
    let running = true
    let visible = true
    let rotation = 0
    const pointer = { x: -9999, y: -9999 }

    const retarget = () => {
      const targets = targetsFor(stateRef.current.shape, width, height, particles.length, stateRef.current.text)
      particles.forEach((particle, index) => {
        particle.tx = targets[index][0]
        particle.ty = targets[index][1]
      })
    }
    stateRef.current.retarget = retarget

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      width = rect.width
      height = rect.height
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const count = Math.round(Math.min(1600, Math.max(520, (width * height) / 220)) * density)
      if (particles.length !== count) {
        particles = Array.from({ length: count }, () => ({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: 0,
          vy: 0,
          tx: 0,
          ty: 0,
          r: Math.random() < 0.1 ? 2.2 : Math.random() * 1.1 + 0.8,
          c: COLORS[Math.floor(Math.random() * COLORS.length)],
          p: Math.random() * Math.PI * 2,
        }))
      }
      retarget()
    }

    const draw = (time) => {
      ctx.clearRect(0, 0, width, height)
      const ring = stateRef.current.shape === 'ring'
      if (ring) rotation += 0.0012
      const cx = width / 2
      const cy = height / 2
      const cos = Math.cos(rotation)
      const sin = Math.sin(rotation)
      for (const particle of particles) {
        let tx = particle.tx
        let ty = particle.ty
        if (ring) {
          // Gira sobre la elipse: normaliza, rota y vuelve a estirar.
          const rx = Math.min(width * 0.46, height * 0.9) || 1
          const ry = height * 0.44 || 1
          const nx = (tx - cx) / rx
          const ny = (ty - cy) / ry
          tx = cx + (nx * cos - ny * sin) * rx
          ty = cy + (nx * sin + ny * cos) * ry
        }
        tx += Math.sin(time * 0.0006 + particle.p) * 1.6
        ty += Math.cos(time * 0.0005 + particle.p) * 1.6
        particle.vx += (tx - particle.x) * 0.02
        particle.vy += (ty - particle.y) * 0.02
        const px = particle.x - pointer.x
        const py = particle.y - pointer.y
        const dist = px * px + py * py
        if (dist < 6400) {
          const push = (6400 - dist) / 6400
          particle.vx += (px / Math.sqrt(dist + 1)) * push * 2.2
          particle.vy += (py / Math.sqrt(dist + 1)) * push * 2.2
        }
        particle.vx *= 0.86
        particle.vy *= 0.86
        particle.x += particle.vx
        particle.y += particle.vy
        ctx.globalAlpha = 0.72 + Math.sin(time * 0.002 + particle.p) * 0.25
        ctx.fillStyle = particle.c
        ctx.fillRect(particle.x, particle.y, particle.r, particle.r)
      }
      ctx.globalAlpha = 1
    }

    const loop = (time) => {
      if (!running) return
      if (visible && document.visibilityState === 'visible') draw(time)
      frame = window.requestAnimationFrame(loop)
    }

    resize()
    if (reduce) {
      particles.forEach((particle) => {
        particle.x = particle.tx
        particle.y = particle.ty
      })
      draw(0)
    } else {
      frame = window.requestAnimationFrame(loop)
    }

    const observer = new ResizeObserver(() => {
      resize()
      if (reduce) {
        particles.forEach((particle) => {
          particle.x = particle.tx
          particle.y = particle.ty
        })
        draw(0)
      }
    })
    observer.observe(canvas)
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
    })
    io.observe(canvas)
    const host = canvas.parentElement
    const move = (event) => {
      const rect = canvas.getBoundingClientRect()
      const point = event.touches?.[0] || event
      pointer.x = point.clientX - rect.left
      pointer.y = point.clientY - rect.top
    }
    const leave = () => {
      pointer.x = -9999
      pointer.y = -9999
    }
    host?.addEventListener('pointermove', move)
    host?.addEventListener('pointerleave', leave)
    host?.addEventListener('touchmove', move, { passive: true })
    host?.addEventListener('touchend', leave)
    document.fonts?.ready.then(() => stateRef.current.shape === 'word' && retarget())

    return () => {
      running = false
      window.cancelAnimationFrame(frame)
      observer.disconnect()
      io.disconnect()
      host?.removeEventListener('pointermove', move)
      host?.removeEventListener('pointerleave', leave)
      host?.removeEventListener('touchmove', move)
      host?.removeEventListener('touchend', leave)
    }
  }, [density])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
    />
  )
}
