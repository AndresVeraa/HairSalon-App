import { useEffect, useRef } from 'react'

// Llama de brasas doradas, de la misma familia que GoldDust. Crece con el
// nivel de la racha: 1 chispa, 2 llama, 3 llama grande con brasas.
const LEVELS = {
  1: { count: 40, height: 0.5, spread: 0.3, embers: 0 },
  2: { count: 70, height: 0.75, spread: 0.38, embers: 3 },
  3: { count: 110, height: 1, spread: 0.45, embers: 8 },
}

export default function GoldFlame({ level = 1, width = 56, height = 72, className = '' }) {
  const ref = useRef(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || !level) return undefined
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = width * dpr
    canvas.height = height * dpr
    ctx.scale(dpr, dpr)
    const cfg = LEVELS[level] || LEVELS[1]
    const baseX = width / 2
    const baseY = height - 6
    const spawn = (ember = false) => ({
      x: baseX + (Math.random() - 0.5) * width * cfg.spread,
      y: baseY - Math.random() * 4,
      vx: (Math.random() - 0.5) * (ember ? 0.5 : 0.25),
      vy: -(ember ? 0.9 + Math.random() * 0.8 : 0.9 + Math.random() * 0.7),
      r: ember ? 0.8 + Math.random() : 2.5 + Math.random() * 3,
      life: 0,
      max: (ember ? 70 : 26 + Math.random() * 30) * cfg.height,
      ember,
    })
    const parts = Array.from({ length: cfg.count }, () => {
      const p = spawn()
      p.life = Math.random() * p.max
      return p
    })
    for (let i = 0; i < cfg.embers; i += 1) parts.push(Object.assign(spawn(true), { life: Math.random() * 60 }))

    const draw = (t) => {
      ctx.globalCompositeOperation = 'source-over'
      ctx.clearRect(0, 0, width, height)
      ctx.globalCompositeOperation = 'lighter'
      for (const p of parts) {
        p.life += 1
        if (p.life > p.max) Object.assign(p, spawn(p.ember))
        const k = p.life / p.max
        // La llama se cierra hacia arriba como una punta.
        p.x += p.vx + (baseX - p.x) * (p.ember ? 0 : 0.06) + Math.sin(t / 300 + p.y / 9) * 0.15
        p.y += p.vy
        const r = p.ember ? p.r : p.r * (1 - k * 0.8)
        const alpha = p.ember ? 1 - k : (1 - k) * 0.22
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2)
        const core = k < 0.2 ? '255,236,190' : k < 0.55 ? '228,200,138' : '190,140,70'
        g.addColorStop(0, `rgba(${core},${alpha})`)
        g.addColorStop(1, 'rgba(201,161,92,0)')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(p.x, p.y, r * 2, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduce) {
      for (let i = 0; i < 40; i += 1) draw(i * 16)
      return undefined
    }
    let frame = 0
    let visible = true
    const loop = (t) => {
      if (visible) draw(t)
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting
          })
        : null
    io?.observe(canvas)
    return () => {
      cancelAnimationFrame(frame)
      io?.disconnect()
    }
  }, [level, width, height])

  return <canvas ref={ref} aria-hidden="true" className={className} style={{ width, height }} />
}
