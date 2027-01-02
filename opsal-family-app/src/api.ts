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
  accounts?: Array<{ id: string; name: string; mask: string; institution: string; balance: number }>
  updatedAt: string
  updatedBy: string
}

export type GroceryItem = {
  id: string
  name: string
  quantity: string | null
  note: string | null
  storeId: string
  checked: boolean
}

export type GroceryStoreState = {
  id: string
  name: string
  badge: string
  description: string
  fulfillment: 'delivery' | 'pickup'
  itemCount: number
  openCount: number
}

export type GroceryListState = {
  stores: GroceryStoreState[]
  groups: Array<GroceryStoreState & { items: GroceryItem[] }>
  items: GroceryItem[]
  openCount: number
  checkedCount: number
}

export type MealRecipe = {
  id: string
  title: string
  prepMinutes: number | null
  cookMinutes: number | null
  servings: number | null
  ingredients: Array<{ name: string; quantity?: string | null }>
  steps: string[]
  sourceUrl: string | null
}

export type MealEntry = {
  id: string
  date: string
  slot: 'breakfast' | 'lunch' | 'snack' | 'dinner'
  title: string
  notes: string | null
  macros: { kcal: number; protein: number; fat: number; carbs: number }
  recipeId: string | null
  recipe: MealRecipe | null
}

export type MealDayPlan = {
  date: string
  meals: MealEntry[]
  totals: { kcal: number; protein: number; fat: number; carbs: number }
  targets: { kcal: number; protein: number; fat: number; carbs: number }
  copyText: string
}

export type MealPlanState = {
  today: string
  targets: { kcal: number; protein: number; fat: number; carbs: number }
  days: MealDayPlan[]
  recipes: MealRecipe[]
}

export type HomeschoolSheet = {
  id: string
  kidId: 'son' | 'cameron'
  date: string
  title: string
  durationMinutes: number
  letterOfTheDay?: string
  checklist: Array<{ id: string; label: string; minutes?: number }>
  workspacePrompt: string
  bonusExercises: Array<{ id: string; label: string; minutes?: number }>
}

export type HomeschoolStudioState = {
  today: string
  kids: Array<{ id: 'son' | 'cameron'; name: string; age: number; blurb: string }>
  sheets: HomeschoolSheet[]
  topics: Array<{ id: string; title: string; notes: string; status: string }>
  rewards: {
    stars: number
    points: number
    lessonsCompleted: number
    interestTheme: string
    projects: Array<{ id: string; title: string; starsNeeded: number; unlocked: boolean }>
  }
  settings: {
    curriculumFolderUrl: string
    rewardsSheetUrl: string
    printerName: string
    printerNotes: string
    printBridgeUrl: string
  }
}

export type BuySearch = {
  id: string
  title: string
  sources: string[]
  budgetUsd: number | null
  urgency: string
  timing: string
  outreachStatus: string
  outreachNotes: string
  status: string
  priceDropTargetUsd: number | null
  maxOfferUsd: number | null
  pickupWindows: string[]
  addressLock: boolean
}

export type BuyFind = {
  id: string
  kind: string
  title: string
  priceUsd: number | null
  condition: string
  url: string
  source: string
  outreachStatus: string
  outreachNotes: string
  status: string
  scamRiskScore: number
  redFlagNotes: string
  recallStatus: string
  recallNotes: string
  kidGear: boolean
  fairPriceLowUsd: number | null
  fairPriceHighUsd: number | null
  maxOfferUsd: number | null
  pickupWindows: string[]
  addressLock: boolean
  addressShareApproved: boolean
  exactAddress: string | null
}

export type SaleListing = {
  id: string
  title: string
  description: string
  salePriceUsd: number
  pickupLocation: string
  status: string
  copyText: string
  platforms: string[]
  minAcceptUsd: number | null
  pickupWindows: string[]
  addressLock: boolean
  addressShareApproved: boolean
  exactAddress: string | null
}

export type ResaleRadarItem = {
  id: string
  title: string
  category: string
  season: string
  notes: string
  suggestedPriceUsd: number | null
  status: string
}

export type BuySellState = {
  searches: BuySearch[]
  finds: BuyFind[]
  listings: SaleListing[]
  radar: ResaleRadarItem[]
  pendingApprovals: Array<{
    dispatchId: string
    kind: 'sale' | 'purchase'
    title: string
    salePriceUsd?: number
    pickupLocation?: string
  }>
}

export type TripsState = {
  today: string
  horizonEnd: string
  horizonStatus: 'booked' | 'in_works' | 'open'
  timeline: Array<{
    month: string
    label: string
    items: Array<{ id: string; title: string; status: string; startDate: string | null; endDate: string | null; calendarSyncStatus: string }>
    openWindows: Array<{ startDate: string; endDate: string; label: string }>
  }>
  ambitions: Array<{ id: string; title: string; kind: string; notes: string; targetCostUsd: number | null }>
  ambitionsYear: number
  budget: {
    annualBudgetUsd: number
    committedUsd: number
    spentUsd: number
    remainingUsd: number
    financeTravelPlanUsd: number
    financeTravelSpentUsd: number
    financeTravelRemainingUsd: number
    financeMonth: string
  }
  suggestions: Array<{
    id: string
    title: string
    estimatedCostUsd: number
    startDate: string
    endDate: string
    windowLabel: string
    ambitionTitle: string | null
    availability: string
  }>
}

export type FreedomPicture = {
  source: 'example' | 'ramit_sync'
  asOf: string
  investmentsAndAssetsUsd: number
  pensionCapitalEquivalentUsd: number
  coastFiTargetUsd: number
  fullFiTargetUsd: number
  tenYearTargetUsd: number
  retirementAge: number
  yearsRemaining: number
  spouseAlreadyRetired: boolean
  currentYear: number
  yearlyTargetUsd: number
  drawdownShare: number
  notes: string
  freedomCapitalUsd: number
  coastFiHit: boolean
  fullFiHit: boolean
  yearlyProgress: number
  tenYearProgress: number
  aheadOfYearlyTarget: boolean
  surplusUsd: number
  drawdownAvailableUsd: number
  exampleLabel: string | null
}

export type FamilyTodo = {
  id: string
  title: string
  status: string
  tags: string[]
  ownerId: 'bruce' | 'summer' | 'shared'
  assignee: 'bruce' | 'summer' | 'shared' | 'bot' | 'annon' | 'cameron' | 'luke' | 'abigail'
  scope: 'one-shot' | 'couple-days' | 'multi-day'
  botLane: 'none' | 'pending' | 'approved'
  priority: 'high' | 'normal' | 'low'
  dueDate: string | null
  snoozedUntil: string | null
  maintenanceId: string | null
  maintenanceBadge: boolean
  notes: string
  timeframe: string
  module: string | null
  moduleId: string | null
  durationMinutes: 5 | 15 | 30 | 60 | 120
  helperBot: string | null
  dailyTop: boolean
  link: string | null
  imageUrl: string | null
  sortOrder: number
  scheduledDate: string | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
}

export type LiveGoal = {
  id: string
  title: string
  saved: number
  target: number
  note: string
}

export type LiveStatus = {
  updatedAt: string
  goals: LiveGoal[]
}

export type MaintenanceItem = {
  id: string
  assetName: string
  task: string
  category: string
  intervalDays: number
  lastCompletedDate: string | null
  nextDueDate: string
  leadWindowDays: number
  assignedTo: string
  notes: string
  status: string
  template: boolean
  calendarSyncStatus: string
}

export type TodosMaintenanceState = {
  today: string
  todos: FamilyTodo[]
  maintenance: MaintenanceItem[]
  templates: MaintenanceItem[]
  history: Array<{ id: string; maintenanceId: string; completedOn: string; completedBy: string }>
  calendar: Array<{ id: string; title: string; date: string; calendarSyncStatus: string }>
}

export type HealthcareState = {
  today: string
  driveFolderUrl: string
  driveFolderLabel: string
  templateLabel: string
  profiles: Array<{
    id: string
    displayName: string
    role: 'parent' | 'child'
    ageLabel: string
    pcp: string
    clinic: string
    contact: string
    insuranceId: string
    insuranceNotes: string
    allergies: string
    notes: string
    driveDocUrl: string
    template: boolean
  }>
  visits: Array<{
    id: string
    personId: string
    personName: string
    title: string
    lastVisit: string | null
    nextDueDate: string | null
    status: string
    template: boolean
  }>
  vaccines: Array<{
    id: string
    personId: string
    personName: string
    vaccine: string
    dose: string
    completedDate: string | null
    plannedTargetDate: string | null
    spacingWindow: string
    clinic: string
    notes: string
    status: string
    template: boolean
  }>
  insurance: Array<{ id: string; category: string; regence: string; kaiser: string; notes: string; template: boolean }>
  checklist: Array<{ id: string; title: string; done: boolean; template: boolean }>
}

export type SpotlightState = {
  today: string
  previewCount: number
  items: Array<{
    id: string
    title: string
    urgency: 'overdue' | 'today' | 'soon'
    dueDate: string | null
    moduleId: string
    moduleLabel: string
    owner: 'bruce' | 'summer' | 'shared'
    action: 'done' | 'review'
  }>
}

export type FamilyCalendarState = {
  today: string
  range: 'today' | 'tomorrow' | 'next3' | 'week' | 'horizon'
  dates: string[]
  googleUrl: string
  syncLabel: string | null
  items: Array<{
    id: string
    date: string
    endDate: string | null
    timeLabel: string | null
    title: string
    category: string
    detail: string
  }>
}

export type WeatherDay = {
  date: string
  icon: string
  highF: number
  lowF: number
  morningF: number | null
  afternoonF: number | null
  rainChance: number
  precipIn: number
  windMph: number
  gearCallout: string
}

export type WeatherStateLive = {
  currentTempF: number | null
  currentLabel: string | null
}

export type WeatherState = {
  place: string
  today: string
  source: 'live' | 'cache' | 'offline'
  fetchedAt: string | null
  note: string | null
  todayWeather: WeatherDay | null
  currentTempF: number | null
  currentLabel: string | null
  days: WeatherDay[]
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
  spotlight: () => req<SpotlightState>('/api/spotlight'),
  calendar: (range: 'today' | 'tomorrow' | 'next3' | 'week' | 'horizon') => req<FamilyCalendarState>(`/api/calendar?range=${range}`),
  weather: () => req<WeatherState>('/api/weather'),
  liveStatus: () => req<LiveStatus>('/api/live-status'),
  completeSpotlight: (id: string) =>
    req<SpotlightState>(`/api/spotlight/${encodeURIComponent(id)}/done`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
  dismissSpotlight: (id: string) =>
    req<SpotlightState>(`/api/spotlight/${encodeURIComponent(id)}/dismiss`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
  finance: () => req<FinanceSnapshot>('/api/finance'),
  groceries: () => req<GroceryListState>('/api/groceries'),
  addGrocery: (input: { name: string; quantity?: string; note?: string; storeId?: string }) =>
    req<GroceryItem>('/api/groceries/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }),
  patchGrocery: (id: string, patch: Record<string, unknown>) =>
    req<GroceryItem>(`/api/groceries/items/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),
  deleteGrocery: (id: string) => req(`/api/groceries/items/${id}`, { method: 'DELETE' }),
  clearCheckedGroceries: () => req('/api/groceries/clear-checked', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
  setStoreFulfillment: (storeId: string, fulfillment: 'delivery' | 'pickup') =>
    req(`/api/groceries/stores/${storeId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fulfillment }),
    }),
  meals: (date?: string) => req<MealPlanState>(`/api/meals${date ? `?date=${date}` : ''}`),
  saveMeal: (input: Record<string, unknown>) =>
    req<MealEntry>('/api/meals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }),
  saveMealTargets: (targets: { kcal: number; protein: number; fat: number; carbs: number }) =>
    req('/api/meals/targets', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(targets),
    }),
  homeschool: () => req<HomeschoolStudioState>('/api/homeschool'),
  saveHomeschoolSettings: (input: Record<string, unknown>) =>
    req('/api/homeschool/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }),
  saveHomeschoolRewards: (input: Record<string, unknown>) =>
    req('/api/homeschool/rewards', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }),
  completeHomeschoolLesson: () =>
    req('/api/homeschool/rewards/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kidId: 'son', stars: 1 }),
    }),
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
  buysell: () => req<BuySellState>('/api/buysell'),
  createBuySearch: (input: Record<string, unknown>) =>
    req('/api/buysell/searches', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }),
  patchBuyFind: (id: string, patch: Record<string, unknown>) =>
    req(`/api/buysell/finds/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) }),
  pursueBuyFind: (id: string) => req(`/api/buysell/finds/${id}/pursue`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
  createSaleListing: (input: Record<string, unknown>) =>
    req('/api/buysell/listings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }),
  submitSaleListing: (id: string) => req(`/api/buysell/listings/${id}/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
  patchBuySearch: (id: string, patch: Record<string, unknown>) =>
    req(`/api/buysell/searches/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) }),
  patchSaleListing: (id: string, patch: Record<string, unknown>) =>
    req(`/api/buysell/listings/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) }),
  shareFindAddress: (id: string) => req(`/api/buysell/finds/${id}/share-address`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
  shareListingAddress: (id: string) => req(`/api/buysell/listings/${id}/share-address`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
  listRadarItem: (id: string) => req(`/api/buysell/radar/${id}/list`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
  trips: () => req<TripsState>('/api/trips'),
  saveTripAmbitions: (input: Record<string, unknown>) =>
    req('/api/trips/ambitions', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }),
  bookTripSuggestion: (id: string) => req(`/api/trips/suggestions/${id}/book`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
  freedom: () => req<FreedomPicture>('/api/freedom'),
  saveFreedom: (input: Record<string, unknown>) =>
    req<FreedomPicture>('/api/freedom', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }),
  todosMaintenance: () => req<TodosMaintenanceState>('/api/todos'),
  battleList: () => req<{ date: string; itemIds: string[] }>('/api/battle-list'),
  saveBattleList: (itemIds: string[]) =>
    req<{ date: string; itemIds: string[] }>('/api/battle-list', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ itemIds }) }),
  wishlist: () => req<{ items: Array<{ id: string; title: string; ownerId: string; estimatedCostUsd: number | null; notes: string; checked: boolean }>; checkin: { month: string; lastMonthReview: string; nextMonthPlan: string; overtimeNotes: string; hangups: string } }>('/api/wishlist'),
  addWish: (input: { title: string; estimatedCostUsd?: number | null; notes?: string }) =>
    req('/api/wishlist/items', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }),
  patchWish: (id: string, patch: Record<string, unknown>) =>
    req(`/api/wishlist/items/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) }),
  saveCheckin: (input: Record<string, unknown>) =>
    req('/api/wishlist/checkin', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }),
  createFamilyTodo: (input: Record<string, unknown>) =>
    req('/api/todos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }),
  completeFamilyTodo: (id: string) => req(`/api/todos/${id}/complete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
  deleteFamilyTodo: (id: string) => req(`/api/todos/${id}`, { method: 'DELETE' }),
  reorderFamilyTodos: (ids: string[]) =>
    req<TodosMaintenanceState>('/api/todos/reorder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) }),
  patchFamilyTodo: (id: string, patch: Record<string, unknown>) =>
    req(`/api/todos/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) }),
  snoozeFamilyTodo: (id: string, until?: string) =>
    req(`/api/todos/${id}/snooze`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(until ? { until } : {}) }),
  createMaintenance: (input: Record<string, unknown>) =>
    req('/api/maintenance/items', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }),
  completeMaintenance: (id: string) => req(`/api/maintenance/items/${id}/complete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
  activateMaintenanceTemplate: (id: string) =>
    req(`/api/maintenance/templates/${id}/activate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
  syncMaintenanceCalendar: (id: string, status: string) =>
    req(`/api/maintenance/items/${id}/calendar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) }),
  healthcare: () => req<HealthcareState>('/api/healthcare'),
  patchHealthProfile: (id: string, patch: Record<string, unknown>) =>
    req(`/api/healthcare/profiles/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) }),
  logHealthVisit: (id: string) => req(`/api/healthcare/visits/${id}/log`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
  createHealthVaccine: (input: Record<string, unknown>) =>
    req('/api/healthcare/vaccines', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }),
  patchHealthVaccine: (id: string, patch: Record<string, unknown>) =>
    req(`/api/healthcare/vaccines/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) }),
  toggleHealthChecklist: (id: string) => req(`/api/healthcare/checklist/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
  saveHealthDrive: (input: Record<string, unknown>) =>
    req('/api/healthcare/drive', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }),
  maintenanceIcs: async () => {
    const response = await fetch('/api/maintenance/calendar.ics', { credentials: 'include', cache: 'no-store' })
    if (!response.ok) throw new Error(`http_${response.status}`)
    return response.text()
  },
  decide: (id: string, decision: 'approve' | 'reject' | 'request_changes', chosenOption?: Record<string, unknown>) =>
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
