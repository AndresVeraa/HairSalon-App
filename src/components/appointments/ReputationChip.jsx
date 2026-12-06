import { reputationText } from '../../utils/reputation'

// Etiqueta de reputación del cliente para el equipo (no la ve el cliente).
const TONES = {
  good: 'bg-[#e6f1dc] text-[#2f5a17]',
  mid: 'bg-[#f6ecd6] text-[#7a5418]',
  bad: 'bg-[#fbe3dd] text-[#8a2a1b]',
}
const DOTS = { good: '🟢', mid: '🟡', bad: '🔴' }

export default function ReputationChip({ reputation, detailed = false }) {
  const info = reputationText(reputation)
  if (!info) return null
  return (
    <span
      className={`inline-flex flex-wrap items-center gap-x-1 rounded-2xl px-2 py-0.5 text-[11px] font-extrabold ${TONES[info.tone]}`}
      title={info.detail}
    >
      <span aria-hidden="true">{DOTS[info.tone]}</span>
      <span className="whitespace-nowrap">{info.label}</span>
      {detailed && info.tone !== 'good' && <span className="font-semibold">· {info.detail}</span>}
    </span>
  )
}
