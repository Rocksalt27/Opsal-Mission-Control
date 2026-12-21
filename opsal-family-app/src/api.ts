export type PersonId = 'bruce' | 'summer'

export type SessionInfo = {
  unlocked: boolean
  person: PersonId | null
  needsIdentity: boolean
  grokSignedIn?: boolean
  forbidden?: boolean
  allowDevSwitcher?: boolean
  production?: boolean
  signedInEmail?: string | null
  identityReason?: string | null
}

export async function readSession(): Promise<SessionInfo> {
  const response = await fetch('/api/session', { credentials: 'include', cache: 'no-store' })
  const contentType = response.headers.get('content-type') || ''
  if (!response.ok || !contentType.includes('application/json')) {
    const detail = (await response.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 180)
    throw new Error(`Session check failed (${response.status}${contentType ? `, ${contentType}` : ''}${detail ? `: ${detail}` : ''})`)
  }
  return (await response.json()) as SessionInfo
}

export type SlotManifest = {
  id: string
  title: string
  description: string
  status: string
  boardOrder: number
  visual: { icon: string; theme: string; railLabel: string; emptyStateCopy: string }
  permissions: { botWriters?: string[] }
  deepLink: string
}

export type ModuleItem = {
  id: string
  slotId: string
  title: string
  status: string
  tags: string[]
  data: Record<string, unknown>
  ownerId: string | null
  version: number
}

export type BoardState = {
  layout: { slotOrder: string[]; hiddenSlots: string[]; version: number }
  slots: SlotManifest[]
  summaries: { slotId: string; headline: string; chips: { label: string; value: string | number; tone?: string }[]; progress?: number }[]
  pendingApprovals: number
  latestBriefDate: string | null
  items: ModuleItem[]
}

export type FinanceCategory = {
  name: string
  actual: number
  plan: number
  remaining: number
  rollover?: number
  available?: number
  watch?: boolean
}

export type FinanceGroup = {
  id: 'fixed' | 'guilt-free'
  title: string
  actual: number
  plan: number
  remaining: number
  status: 'under' | 'over'
  rollover?: number
  available?: number
  categories: FinanceCategory[]
}

export type FinanceSnapshot = {
  month: string
  monthLabel: string
  asOf: string
  day: number
  daysInMonth: number
  source: 'monarch'
  groups: FinanceGroup[]
  creditCard: {
    account: string
    mask: string
    institution: string
    ownership: string
    balance: number
    lastSyncedAt: string
  }
  updatedAt: string
  updatedBy: string
}

export type Dispatch = {
  id: string
  targetBot: string
  status: string
  autonomyTier: string
  instruction: Record<string, unknown>
  preparedResult?: Record<string, unknown>
  correlationId: string
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: 'include', cache: 'no-store', ...init })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error((body as { error?: string; message?: string }).message || (body as { error?: string }).error || `http_${response.status}`)
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

export const api = {
  session: () => req<SessionInfo>('/api/session'),
  unlock: (password: string) =>
    req('/api/unlock', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) }),
  identity: (person: PersonId) =>
    req('/api/identity', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ person }) }),
  lock: () => req('/api/lock', { method: 'POST' }),
  me: () => req<{ person: PersonId; displayName: string; fullAdmin: boolean }>('/api/me'),
  board: () => req<BoardState>('/api/board'),
  finance: () => req<FinanceSnapshot>('/api/finance'),
  createTodo: (input: { title: string; tags: string[]; ownerId: PersonId }) =>
    req<ModuleItem>('/api/modules/todos/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'todo', title: input.title, tags: input.tags, ownerId: input.ownerId }),
    }),
  patchTodo: (id: string, patch: Record<string, unknown>) =>
    req<ModuleItem>(`/api/modules/todos/items/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),
  dispatches: (status?: string) => req<Dispatch[]>(`/api/hub/dispatches${status ? `?status=${status}` : ''}`),
  decide: (id: string, decision: 'approve' | 'reject', chosenOption?: Record<string, unknown>) =>
    req<Dispatch>(`/api/hub/dispatches/${id}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, decidedVia: 'web', chosenOption }),
    }),
  demoAppointment: () => req('/api/hub/demo/appointment', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
  brief: () => req<{ briefDate: string; shortText: string; status: string; missingFrom: string[]; voice?: { script: string; status: string } }>('/api/brief/latest'),
  quietHours: () => req<Record<string, unknown>>('/api/notifications/preferences/quiet-hours'),
  saveQuietHours: (policy: Record<string, unknown>) =>
    req('/api/notifications/preferences/quiet-hours', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(policy),
    }),
  notificationRules: () => req<Record<string, unknown>[]>('/api/notifications/rules'),
  bots: () => req<{ id: string; displayName: string; status: string; notes?: string }[]>('/api/bots'),
  audit: () => req<Record<string, unknown>[]>('/api/audit'),
  testPush: () => req('/api/notifications/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
  saveLayout: (slotOrder: string[], version: number) =>
    req('/api/board/layout', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'If-Match': String(version) },
      body: JSON.stringify({ slotOrder, version }),
    }),
}
