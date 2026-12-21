import { useEffect, useState, type ReactNode } from 'react'

export function ProgressRing({
  value,
  max,
  label,
  color,
  size = 92,
}: {
  value: number
  max: number
  label: string
  color: string
  size?: number
}) {
  const [shown, setShown] = useState(0)
  const r = 36
  const c = 2 * Math.PI * r
  const pct = max === 0 ? 0 : Math.min(value / max, 1)

  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(pct))
    return () => cancelAnimationFrame(id)
  }, [pct])

  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg viewBox="0 0 92 92" aria-hidden="true">
        <circle cx="46" cy="46" r={r} className="ring-track" />
        <circle
          cx="46"
          cy="46"
          r={r}
          className="ring-value"
          stroke={color}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - shown)}
        />
      </svg>
      <div className="ring-label">
        <strong>{label}</strong>
      </div>
    </div>
  )
}

export function FuelMeter({
  label,
  used,
  cap,
  target,
  watch,
}: {
  label: string
  used: number
  cap: number
  target: string
  watch?: boolean
}) {
  const pct = Math.min((used / cap) * 100, 100)
  const overflow = used > cap
  return (
    <div className={`meter ${watch ? 'meter-watch' : ''}`}>
      <div className="meter-top">
        <span>{label}</span>
        <strong>
          ${used.toLocaleString()} / ${cap.toLocaleString()}
        </strong>
      </div>
      <div className="meter-track" aria-hidden="true">
        <div className="meter-fill" style={{ width: `${overflow ? 100 : pct}%` }} />
        {overflow ? <div className="meter-overflow" /> : null}
      </div>
      <div className="meter-foot">
        <span>{target}</span>
        {watch ? <span className="watch-pill">WATCH</span> : <span>{Math.round((used / cap) * 100)}%</span>}
      </div>
    </div>
  )
}

export function CheckRow({
  checked,
  onToggle,
  when,
  title,
}: {
  checked: boolean
  onToggle: () => void
  when?: string
  title: string
}) {
  return (
    <button type="button" className={`check-row ${checked ? 'is-on' : ''}`} onClick={onToggle} aria-pressed={checked}>
      <span className="check-box" aria-hidden="true">
        {checked ? '✓' : ''}
      </span>
      <span className="check-copy">
        {when ? <em>{when}</em> : null}
        <span>{title}</span>
      </span>
    </button>
  )
}

export function SectionTitle({ kicker, title, extra }: { kicker?: string; title: string; extra?: ReactNode }) {
  return (
    <div className="section-title">
      <div>
        {kicker ? <p className="kicker">{kicker}</p> : null}
        <h3>{title}</h3>
      </div>
      {extra}
    </div>
  )
}

export function Confetti({ fire }: { fire: boolean }) {
  if (!fire) return null
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: 28 }, (_, i) => (
        <i key={i} style={{ ['--i' as string]: i }} />
      ))}
    </div>
  )
}
