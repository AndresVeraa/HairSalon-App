// Acabados de la tarjeta del cliente. Todos comparten la línea negro y oro:
// solo cambian el fondo y el tono del dorado para que siga viéndose formal.
export const CARD_FINISHES = [
  {
    id: 'oro',
    label: 'Negro y oro',
    bg: 'linear-gradient(140deg, #2a251d 0%, #17140f 55%, #2b2318 100%)',
    accent: '#e4c88a',
    ink: '#121212',
    text: '#f7f2ea',
    muted: '#b9ae9c',
  },
  {
    id: 'champan',
    label: 'Champán',
    bg: 'linear-gradient(140deg, #f1e4c6 0%, #d8bf8e 55%, #ecdcb6 100%)',
    accent: '#6e5020',
    ink: '#f7f2ea',
    text: '#2a2116',
    muted: '#6b5a40',
  },
  {
    id: 'marfil',
    label: 'Marfil',
    bg: 'linear-gradient(140deg, #fbf7ef 0%, #e9e0cf 55%, #f6f0e4 100%)',
    accent: '#8c6a2f',
    ink: '#fbf7ef',
    text: '#241d14',
    muted: '#6f6352',
  },
  {
    id: 'esmeralda',
    label: 'Esmeralda',
    bg: 'linear-gradient(140deg, #164536 0%, #0a1f19 55%, #133a2e 100%)',
    accent: '#e4c88a',
    ink: '#0a1f19',
    text: '#f3efe4',
    muted: '#a9b8aa',
  },
  {
    id: 'borgona',
    label: 'Borgoña',
    bg: 'linear-gradient(140deg, #561a26 0%, #26090f 55%, #4a1620 100%)',
    accent: '#e8c98e',
    ink: '#26090f',
    text: '#f7efe6',
    muted: '#c4a9a2',
  },
  {
    id: 'grafito',
    label: 'Grafito',
    bg: 'linear-gradient(140deg, #3d3d40 0%, #1b1b1d 55%, #333336 100%)',
    accent: '#dcd6cb',
    ink: '#1b1b1d',
    text: '#f4f3f0',
    muted: '#a8a5a0',
  },
]

export const getFinish = (id) => CARD_FINISHES.find((finish) => finish.id === id) || CARD_FINISHES[0]

export const finishStyle = (id) => {
  const f = getFinish(id)
  return {
    '--card-bg': f.bg,
    '--card-accent': f.accent,
    '--card-ink': f.ink,
    '--card-text': f.text,
    '--card-muted': f.muted,
  }
}

// Racha: cortes seguidos sin dejar pasar más de STREAK_DAYS entre uno y otro.
export const STREAK_DAYS = 35
const DAY = 86400000
const dayStart = (value) => {
  const d = new Date(value)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

export function getCutStreak(history = [], now = new Date()) {
  const days = [
    ...new Set(
      history
        .filter((item) => /corte/i.test(item?.service_type || '') && item?.created_at)
        .map((item) => dayStart(item.created_at)),
    ),
  ].sort((a, b) => b - a)
  if (!days.length) return { streak: 0, daysLeft: 0, lost: false }
  const sinceLast = Math.round((dayStart(now) - days[0]) / DAY)
  if (sinceLast > STREAK_DAYS) return { streak: 0, daysLeft: 0, lost: true }
  let streak = 1
  for (let i = 1; i < days.length; i += 1) {
    if (Math.round((days[i - 1] - days[i]) / DAY) > STREAK_DAYS) break
    streak += 1
  }
  return { streak, daysLeft: STREAK_DAYS - sinceLast, lost: false }
}

export const flameLevel = (streak) => (streak >= 6 ? 3 : streak >= 3 ? 2 : streak >= 1 ? 1 : 0)
