export type TimedBlock = { title: string; timeLabel: string | null }

function minutesOf(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(value.trim())
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

function labelOf(total: number): string {
  const hour = Math.floor(total / 60)
  const minute = total % 60
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

export function freeWindows(blocks: TimedBlock[], dayStart = 8 * 60, dayEnd = 18 * 60): Array<{ start: string; end: string; minutes: number }> {
  const busy = blocks
    .map((block) => {
      const [startRaw, endRaw] = (block.timeLabel ?? '').split('–')
      const start = startRaw ? minutesOf(startRaw) : null
      const end = endRaw ? minutesOf(endRaw) : start == null ? null : start + 30
      return start == null || end == null ? null : { start, end: Math.max(end, start + 15) }
    })
    .filter((block): block is { start: number; end: number } => block != null)
    .sort((a, b) => a.start - b.start)

  const windows: Array<{ start: string; end: string; minutes: number }> = []
  let cursor = dayStart
  for (const block of busy) {
    if (block.start - cursor >= 30) windows.push({ start: labelOf(cursor), end: labelOf(block.start), minutes: block.start - cursor })
    cursor = Math.max(cursor, block.end)
  }
  if (dayEnd - cursor >= 30) windows.push({ start: labelOf(cursor), end: labelOf(dayEnd), minutes: dayEnd - cursor })
  return windows
}

export function fitsWindow(minutes: number, windows: Array<{ minutes: number }>): boolean {
  return windows.some((window) => window.minutes >= minutes)
}
