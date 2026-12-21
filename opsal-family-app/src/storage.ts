import type { BoardState, BucketId, CustomTodo, DecisionVote, Mode } from './types'

const KEY = 'opsal-mission-control-v1'

const DEFAULT_CHECKS: Record<string, boolean> = {
  'week-sienna-traction': true,
  'buy-sienna-traction': true,
}

export const EMPTY_STATE: BoardState = {
  checks: { ...DEFAULT_CHECKS },
  customTodos: [],
  otShifts: [],
  decisions: {},
  mode: 'today',
  bucket: 'dated',
}

export function loadState(): BoardState {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...EMPTY_STATE, checks: { ...DEFAULT_CHECKS } }
    const parsed = JSON.parse(raw) as Partial<BoardState>
    return {
      checks: { ...DEFAULT_CHECKS, ...(parsed.checks ?? {}) },
      customTodos: Array.isArray(parsed.customTodos) ? parsed.customTodos : [],
      otShifts: Array.isArray(parsed.otShifts) ? parsed.otShifts : [],
      decisions: parsed.decisions ?? {},
      mode: parsed.mode === 'horizon' ? 'horizon' : 'today',
      bucket:
        parsed.bucket === 'shared' || parsed.bucket === 'purchase' || parsed.bucket === 'longterm'
          ? parsed.bucket
          : 'dated',
    }
  } catch {
    return { ...EMPTY_STATE, checks: { ...DEFAULT_CHECKS } }
  }
}

export function saveState(state: BoardState) {
  localStorage.setItem(KEY, JSON.stringify(state))
}

export function toggleCheck(state: BoardState, id: string): BoardState {
  return { ...state, checks: { ...state.checks, [id]: !state.checks[id] } }
}

export function addCustomTodo(state: BoardState, text: string, bucket: BucketId): BoardState {
  const todo: CustomTodo = {
    id: `custom-${Date.now()}`,
    text: text.trim(),
    bucket,
  }
  return { ...state, customTodos: [todo, ...state.customTodos] }
}

export function toggleShift(state: BoardState, n: number): BoardState {
  const has = state.otShifts.includes(n)
  const otShifts = has ? state.otShifts.filter((x) => x !== n) : [...state.otShifts, n].sort((a, b) => a - b)
  return { ...state, otShifts }
}

export function setDecision(state: BoardState, id: string, vote: DecisionVote): BoardState {
  const current = state.decisions[id]
  const next = current === vote ? undefined : vote
  const decisions = { ...state.decisions }
  if (next) decisions[id] = next
  else delete decisions[id]
  return { ...state, decisions }
}

export function setMode(state: BoardState, mode: Mode): BoardState {
  return { ...state, mode }
}

export function setBucket(state: BoardState, bucket: BucketId): BoardState {
  return { ...state, bucket }
}
