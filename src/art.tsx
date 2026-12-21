import type { ReactNode } from 'react'

type SvgProps = { className?: string; title?: string }

function Frame({ className, title, children, viewBox = '0 0 160 120' }: SvgProps & { children: ReactNode; viewBox?: string }) {
  return (
    <svg className={className} viewBox={viewBox} role="img" aria-label={title} aria-hidden={title ? undefined : true}>
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  )
}

export function HeaderBanner({ className }: SvgProps) {
  return (
    <Frame className={className} title="Opsal Family Mission Control banner" viewBox="0 0 360 92">
      <defs>
        <linearGradient id="sky" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#2a1050" />
          <stop offset="1" stopColor="#0b1b3a" />
        </linearGradient>
      </defs>
      <rect width="360" height="92" rx="18" fill="url(#sky)" />
      <circle cx="312" cy="22" r="10" fill="#fde68a" />
      <circle cx="48" cy="18" r="1.6" fill="#fff" />
      <circle cx="92" cy="28" r="1.2" fill="#fff" />
      <circle cx="140" cy="14" r="1.4" fill="#fde68a" />
      <circle cx="210" cy="20" r="1.1" fill="#fff" />
      <path d="M0 70c40-18 70-8 110-16 38-8 62 8 104 2 46-6 78 10 146 4v32H0z" fill="#1e3a5f" />
      <path d="M210 78l38-34 28 22 22-16 62 28v14H210z" fill="#334155" />
      <path d="M248 44l10-8 8 10" fill="#e2e8f0" />
      <rect x="28" y="46" width="46" height="32" rx="4" fill="#ef4444" />
      <rect x="36" y="54" width="12" height="14" rx="2" fill="#fecaca" />
      <rect x="54" y="54" width="12" height="14" rx="2" fill="#fecaca" />
      <polygon points="24,46 51,28 78,46" fill="#b91c1c" />
      <rect x="46" y="62" width="10" height="16" fill="#7f1d1d" />
      <circle cx="51" cy="40" r="4" fill="#fbbf24" />
      <rect x="92" y="58" width="28" height="20" rx="3" fill="#fb7185" />
      <polygon points="88,58 106,44 124,58" fill="#e11d48" />
      <rect x="102" y="66" width="8" height="12" fill="#9f1239" />
      <circle cx="168" cy="62" r="10" fill="#34d399" />
      <rect x="164" y="70" width="8" height="10" fill="#065f46" />
      <text x="132" y="24" fill="#fdf4ff" fontFamily="Fredoka, sans-serif" fontSize="13" fontWeight="700">
        Mission Control
      </text>
    </Frame>
  )
}

export function FireStationArt({ className }: SvgProps) {
  return (
    <Frame className={className} title="Fire station">
      <rect width="160" height="120" rx="18" fill="#3f0d1a" />
      <circle cx="128" cy="24" r="12" fill="#fb7185" opacity="0.5" />
      <rect x="28" y="48" width="104" height="52" rx="6" fill="#ef4444" />
      <polygon points="20,50 80,18 140,50" fill="#b91c1c" />
      <rect x="42" y="62" width="22" height="22" rx="3" fill="#fecdd3" />
      <rect x="96" y="62" width="22" height="22" rx="3" fill="#fecdd3" />
      <rect x="70" y="70" width="20" height="30" fill="#7f1d1d" />
      <circle cx="80" cy="38" r="7" fill="#fbbf24" />
      <rect x="18" y="96" width="124" height="8" rx="4" fill="#9f1239" />
    </Frame>
  )
}

export function MountainArt({ className }: SvgProps) {
  return (
    <Frame className={className} title="Mountain goal ladder">
      <rect width="160" height="120" rx="18" fill="#042f2e" />
      <circle cx="124" cy="26" r="12" fill="#fde68a" />
      <path d="M8 104L52 38l24 30 22-40 54 76z" fill="#0f766e" />
      <path d="M52 38l12 16-8 4z" fill="#ecfeff" />
      <path d="M98 28l10 14-8 3z" fill="#ecfeff" />
      <path d="M0 104h160v16H0z" fill="#115e59" />
      <circle cx="36" cy="92" r="6" fill="#34d399" />
      <circle cx="64" cy="80" r="6" fill="#2dd4bf" />
      <circle cx="96" cy="68" r="6" fill="#5eead4" />
      <circle cx="124" cy="56" r="6" fill="#99f6e4" />
    </Frame>
  )
}

export function MoneyGaugeArt({ className }: SvgProps) {
  return (
    <Frame className={className} title="Money gauge">
      <rect width="160" height="120" rx="18" fill="#042f2e" />
      <path d="M28 86a52 52 0 0 1 104 0" fill="none" stroke="#134e4a" strokeWidth="14" strokeLinecap="round" />
      <path d="M28 86a52 52 0 0 1 78-44" fill="none" stroke="#34d399" strokeWidth="14" strokeLinecap="round" />
      <circle cx="80" cy="86" r="8" fill="#fbbf24" />
      <path d="M80 86l28-30" stroke="#fef3c7" strokeWidth="4" strokeLinecap="round" />
      <text x="80" y="112" textAnchor="middle" fill="#99f6e4" fontSize="12" fontFamily="Fredoka, sans-serif">
        MTD
      </text>
    </Frame>
  )
}

export function ChefArt({ className }: SvgProps) {
  return (
    <Frame className={className} title="Chef cook mode">
      <rect width="160" height="120" rx="18" fill="#431407" />
      <ellipse cx="80" cy="38" rx="28" ry="18" fill="#fff7ed" />
      <rect x="58" y="38" width="44" height="16" rx="4" fill="#ffedd5" />
      <circle cx="80" cy="68" r="18" fill="#fdba74" />
      <circle cx="73" cy="66" r="2.4" fill="#7c2d12" />
      <circle cx="87" cy="66" r="2.4" fill="#7c2d12" />
      <path d="M73 76c4 4 10 4 14 0" stroke="#7c2d12" strokeWidth="2" fill="none" strokeLinecap="round" />
      <rect x="54" y="86" width="52" height="22" rx="8" fill="#fb923c" />
      <circle cx="40" cy="96" r="10" fill="#f97316" />
      <circle cx="122" cy="94" r="12" fill="#f59e0b" />
    </Frame>
  )
}

export function KidStickerArt({ className }: SvgProps) {
  return (
    <Frame className={className} title="Homeschool stickers">
      <rect width="160" height="120" rx="18" fill="#0c1a3a" />
      <circle cx="48" cy="58" r="26" fill="#38bdf8" />
      <circle cx="112" cy="62" r="22" fill="#818cf8" />
      <text x="48" y="66" textAnchor="middle" fill="#082f49" fontSize="28" fontFamily="Fredoka, sans-serif" fontWeight="700">
        r
      </text>
      <text x="112" y="70" textAnchor="middle" fill="#eef2ff" fontSize="22" fontFamily="Fredoka, sans-serif" fontWeight="700">
        m
      </text>
      <circle cx="78" cy="28" r="8" fill="#fbbf24" />
      <path d="M74 28l3 3 6-7" stroke="#78350f" strokeWidth="2" fill="none" />
    </Frame>
  )
}

export function RobotAvatar({ kind, className }: SvgProps & { kind: string }) {
  const palette: Record<string, { bg: string; body: string; accent: string }> = {
    chief: { bg: '#2e1065', body: '#a78bfa', accent: '#fbbf24' },
    ramit: { bg: '#042f2e', body: '#34d399', accent: '#fde68a' },
    meal: { bg: '#431407', body: '#fb923c', accent: '#fff7ed' },
    cal: { bg: '#0c1a3a', body: '#38bdf8', accent: '#e0f2fe' },
    school: { bg: '#1e1b4b', body: '#818cf8', accent: '#c7d2fe' },
    mark: { bg: '#134e4a', body: '#2dd4bf', accent: '#fef3c7' },
    future: { bg: '#1e1b4b', body: '#64748b', accent: '#cbd5e1' },
  }
  const p = palette[kind] ?? palette.future
  return (
    <Frame className={className} title={`${kind} bot avatar`} viewBox="0 0 80 80">
      <rect width="80" height="80" rx="22" fill={p.bg} />
      <rect x="18" y="24" width="44" height="36" rx="12" fill={p.body} />
      <rect x="28" y="14" width="24" height="12" rx="6" fill={p.accent} />
      <circle cx="40" cy="12" r="4" fill={p.accent} />
      <circle cx="32" cy="40" r="5" fill="#0f172a" />
      <circle cx="48" cy="40" r="5" fill="#0f172a" />
      <circle cx="33.5" cy="38.5" r="1.6" fill="#fff" />
      <circle cx="49.5" cy="38.5" r="1.6" fill="#fff" />
      <rect x="32" y="50" width="16" height="4" rx="2" fill="#0f172a" />
      {kind === 'chief' ? <path d="M28 18l12-8 12 8" fill="#fbbf24" /> : null}
      {kind === 'meal' ? <ellipse cx="40" cy="20" rx="14" ry="7" fill="#fff7ed" /> : null}
      {kind === 'ramit' ? <circle cx="58" cy="58" r="8" fill="#fbbf24" /> : null}
    </Frame>
  )
}

export function CountdownArt({ kind, className }: SvgProps & { kind: 'arch' | 'forest' | 'lodge' | 'road' }) {
  if (kind === 'arch') {
    return (
      <Frame className={className} title="St. Louis arch">
        <rect width="160" height="120" rx="18" fill="#3b0764" />
        <circle cx="128" cy="24" r="10" fill="#f9a8d4" />
        <path d="M48 104c0-48 16-80 32-80s32 32 32 80" fill="none" stroke="#f5d0fe" strokeWidth="10" />
        <rect x="20" y="100" width="120" height="8" rx="4" fill="#6b21a8" />
      </Frame>
    )
  }
  if (kind === 'forest') {
    return (
      <Frame className={className} title="Forest school">
        <rect width="160" height="120" rx="18" fill="#3b0764" />
        <circle cx="30" cy="24" r="8" fill="#fde68a" />
        <polygon points="40,96 62,40 84,96" fill="#4ade80" />
        <polygon points="78,96 104,28 130,96" fill="#22c55e" />
        <rect x="58" y="88" width="8" height="16" fill="#854d0e" />
        <rect x="100" y="86" width="8" height="18" fill="#854d0e" />
        <circle cx="118" cy="78" r="7" fill="#fb7185" />
      </Frame>
    )
  }
  if (kind === 'lodge') {
    return (
      <Frame className={className} title="Timberline lodge">
        <rect width="160" height="120" rx="18" fill="#3b0764" />
        <path d="M0 78L48 28l28 30 24-26 60 46v42H0z" fill="#6d28d9" />
        <path d="M48 28l10 14-8 2z" fill="#fae8ff" />
        <rect x="58" y="70" width="44" height="30" fill="#f5d0fe" />
        <polygon points="52,70 80,50 108,70" fill="#a21caf" />
        <rect x="74" y="82" width="12" height="18" fill="#6b21a8" />
      </Frame>
    )
  }
  return (
    <Frame className={className} title="Missouri road trip">
      <rect width="160" height="120" rx="18" fill="#3b0764" />
      <circle cx="126" cy="26" r="12" fill="#f9a8d4" />
      <path d="M0 86c30-10 50 8 80 0s50-16 80-6v40H0z" fill="#7e22ce" />
      <path d="M20 120c20-40 40-40 60 0" fill="none" stroke="#f5d0fe" strokeWidth="8" />
      <rect x="96" y="70" width="36" height="18" rx="6" fill="#f472b6" />
      <circle cx="106" cy="90" r="5" fill="#1e1b4b" />
      <circle cx="124" cy="90" r="5" fill="#1e1b4b" />
    </Frame>
  )
}

export function WeatherArt({ className }: SvgProps) {
  return (
    <Frame className={className} title="Rainy West Linn" viewBox="0 0 48 48">
      <circle cx="20" cy="20" r="10" fill="#93c5fd" />
      <ellipse cx="28" cy="24" rx="12" ry="8" fill="#dbeafe" />
      <path d="M18 34l-2 6M26 34l-2 6M34 34l-2 6" stroke="#60a5fa" strokeWidth="2.4" strokeLinecap="round" />
    </Frame>
  )
}

export function LetterBadge({ letter, earned, className }: SvgProps & { letter: string; earned?: boolean }) {
  return (
    <Frame className={className} title={`Letter ${letter}`} viewBox="0 0 72 72">
      <rect width="72" height="72" rx="20" fill={earned ? '#38bdf8' : '#1e293b'} stroke={earned ? '#7dd3fc' : '#475569'} strokeWidth="3" />
      <text x="36" y="46" textAnchor="middle" fill={earned ? '#082f49' : '#94a3b8'} fontSize="30" fontFamily="Fredoka, sans-serif" fontWeight="700">
        {letter}
      </text>
      {earned ? (
        <circle cx="56" cy="16" r="10" fill="#22c55e" />
      ) : (
        <rect x="48" y="10" width="16" height="12" rx="3" fill="#64748b" />
      )}
      {earned ? <path d="M51 16l3 3 6-7" stroke="#052e16" strokeWidth="2.2" fill="none" /> : null}
    </Frame>
  )
}

export function NorthStarArt({ className }: SvgProps) {
  return (
    <Frame className={className} title="North star retirement" viewBox="0 0 120 120">
      <circle cx="60" cy="60" r="54" fill="#042f2e" />
      <path d="M60 14l10 28h30L76 60l10 30-26-18-26 18 10-30L20 42h30z" fill="#fbbf24" />
      <circle cx="60" cy="60" r="10" fill="#fef3c7" />
    </Frame>
  )
}

export function StreakFlame({ className }: SvgProps) {
  return (
    <Frame className={className} title="No-alcohol streak flame" viewBox="0 0 64 64">
      <path d="M32 6c8 12 4 16 10 22 8 8 8 22-2 30-12 8-28 2-30-12-2-12 8-16 10-24 2 8 8 8 12-16z" fill="#fb923c" />
      <path d="M32 28c4 6 2 8 5 12 4 4 3 12-2 15-7 4-14 0-15-7 0-6 5-8 6-12 1 4 4 4 6-8z" fill="#fde68a" />
    </Frame>
  )
}
