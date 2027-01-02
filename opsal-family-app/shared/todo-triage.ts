import { addDays } from './maintenance.ts'

export const TODO_DURATIONS = [5, 15, 30, 60, 120] as const
export type TodoDuration = (typeof TODO_DURATIONS)[number]

export const HELPER_BOTS = [
  { id: 'chief-bot', label: 'Chief Bot' },
  { id: 'summer-boss-bot', label: 'Boss Bot' },
  { id: 'meal-bot', label: 'Meal Bot' },
  { id: 'ramit', label: 'Ramit Bot' },
  { id: 'homeschool', label: 'Homeschool Bot' },
] as const

export type HelperBotId = (typeof HELPER_BOTS)[number]['id']

export const MODULE_TAGS = [
  { id: 'meals', label: 'Meals' },
  { id: 'maintenance', label: 'Maintenance' },
  { id: 'healthcare', label: 'Healthcare' },
  { id: 'finance', label: 'Monthly Money' },
  { id: 'buysell', label: 'Marketplace' },
  { id: 'homeschool', label: 'Homeschool' },
  { id: 'trips', label: 'Trips' },
] as const

export const KIDS = [
  { id: 'annon', label: 'Annon' },
  { id: 'cameron', label: 'Cameron' },
  { id: 'luke', label: 'Luke' },
  { id: 'abigail', label: 'Abigail' },
] as const

export type KidId = (typeof KIDS)[number]['id']

export const TODO_SCOPES = [
  { id: 'one-shot', label: 'One-shot' },
  { id: 'couple-days', label: 'Couple days' },
  { id: 'multi-day', label: 'Multi-day' },
] as const

export type TodoScope = (typeof TODO_SCOPES)[number]['id']

export const TIMEFRAME_BUCKETS = [
  { id: 'today', label: 'Today' },
  { id: 'this_week', label: 'This week' },
  { id: 'soon', label: 'Soon' },
  { id: 'spring', label: 'Spring' },
  { id: 'someday', label: 'Someday' },
] as const

export type SmartDefaults = {
  assignee: 'bruce' | 'summer' | 'shared' | 'bot'
  helperBot: HelperBotId | null
  durationMinutes: TodoDuration
  priority: 'high' | 'normal' | 'low'
  timeframe: string
  module: string | null
}

export function durationOf(value: unknown, fallback: TodoDuration = 15): TodoDuration {
  const next = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  return (TODO_DURATIONS as readonly number[]).includes(next) ? (next as TodoDuration) : fallback
}

export function helperBotOf(value: unknown): HelperBotId | null {
  return HELPER_BOTS.some((bot) => bot.id === value) ? (value as HelperBotId) : null
}

export function kidOf(value: unknown): KidId | null {
  return KIDS.some((kid) => kid.id === value) ? (value as KidId) : null
}

export function scopeOf(value: unknown): TodoScope {
  return value === 'couple-days' || value === 'multi-day' ? value : 'one-shot'
}

export function httpUrlOf(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!/^https?:\/\//i.test(trimmed)) return null
  return trimmed.slice(0, 500)
}

export function smartDefaults(title: string, person: 'bruce' | 'summer' = 'bruce'): SmartDefaults {
  const text = title.toLowerCase()
  if (/\b(call|appointment|refund|research|book)\b/.test(text)) {
    return { assignee: 'bot', helperBot: 'chief-bot', durationMinutes: 15, priority: 'high', timeframe: 'today', module: null }
  }
  if (/\b(meal|dinner|lunch|breakfast|cook|recipe)\b/.test(text)) {
    return { assignee: person, helperBot: 'meal-bot', durationMinutes: 30, priority: 'normal', timeframe: 'today', module: 'meals' }
  }
  if (/\b(grocery|groceries|costco|milk)\b/.test(text)) {
    return { assignee: 'shared', helperBot: null, durationMinutes: 30, priority: 'normal', timeframe: 'this_week', module: 'groceries' }
  }
  if (/\b(budget|bill|money|ramit)\b/.test(text)) {
    return { assignee: 'bot', helperBot: 'ramit', durationMinutes: 15, priority: 'normal', timeframe: 'this_week', module: 'finance' }
  }
  if (/\b(homeschool|lesson|worksheet)\b/.test(text)) {
    return { assignee: 'summer', helperBot: 'homeschool', durationMinutes: 30, priority: 'normal', timeframe: 'this_week', module: 'homeschool' }
  }
  if (/\b(filter|hvac|oil|tire|gutter|maintenance)\b/.test(text)) {
    return { assignee: 'bruce', helperBot: null, durationMinutes: 60, priority: 'normal', timeframe: 'this_week', module: 'maintenance' }
  }
  if (/\b(sell|marketplace|listing)\b/.test(text)) {
    return { assignee: 'shared', helperBot: null, durationMinutes: 15, priority: 'high', timeframe: 'today', module: 'buysell' }
  }
  return { assignee: 'shared', helperBot: null, durationMinutes: 15, priority: 'normal', timeframe: 'this_week', module: null }
}

export function timeframeFromDue(dueDate: string | null, today: string): string {
  if (!dueDate) return 'someday'
  if (dueDate <= today) return 'today'
  if (dueDate <= addDays(today, 7)) return 'this_week'
  if (dueDate <= `${today.slice(0, 4)}-12-31`) return 'before_dec_31'
  if (dueDate.slice(5, 7) === '01') return 'january'
  if (dueDate.slice(5, 7) === '02' || dueDate.slice(5, 7) === '03') return 'feb_march'
  return 'someday'
}

export function batchOf(title: string, tags: string[], module: string | null): string {
  const text = `${title} ${tags.join(' ')} ${module ?? ''}`.toLowerCase()
  if (/\b(call|phone|appointment)\b/.test(text)) return 'Phone calls'
  if (/\b(errand|pickup|return|grocery)\b/.test(text)) return 'Errands'
  if (module === 'maintenance' || tags.includes('maintenance') || /\b(filter|hvac|oil)\b/.test(text)) return 'Maintenance'
  if (module === 'finance' || /\b(budget|bill|money)\b/.test(text)) return 'Budget check'
  return 'Everything else'
}

export function isImminent(todo: { status: string; dueDate: string | null; snoozedUntil: string | null }, today: string): boolean {
  if (todo.status === 'done') return false
  if (todo.snoozedUntil && todo.snoozedUntil > today) return false
  if (!todo.dueDate) return false
  return todo.dueDate <= addDays(today, 7)
}

export function fitsDuration(durationMinutes: number, windowMinutes: number): boolean {
  return durationMinutes <= windowMinutes
}
