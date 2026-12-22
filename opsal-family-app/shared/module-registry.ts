/**
 * Opsal Family App — Module Registry contract
 * -------------------------------------------
 * Defines the 8 pre-mapped, EMPTY module slots and the plugin interface every
 * future module must implement. Foundation only: no module business logic.
 *
 * Pure types + constants. No runtime dependencies, so this file is shared
 * verbatim by the backend, the web app, and the Capacitor Android app.
 */

// ---------------------------------------------------------------------------
// Identity basics (kept here so the registry has no circular imports;
// shared/auth-roles.ts re-exports and extends them).
// ---------------------------------------------------------------------------

export type PersonId = "bruce" | "summer";

/** Bots known today plus room for future bots (string keeps the list open). */
export type KnownBotId =
  | "chief-bot"
  | "summer-boss-bot"
  | "cal"
  | "meal-bot"
  | "ramit-bot"
  | "homeschool-bot"
  | "mark"
  | "scratch-pad"
  | "vacation-planner"
  | "maintenance"
  | "healthcare"
  | "call-bot";

export type BotId = KnownBotId | (string & {});

// ---------------------------------------------------------------------------
// Module slots
// ---------------------------------------------------------------------------

export const MODULE_SLOT_IDS = [
  "goals",
  "finance",
  "homeschool",
  "todos",
  "groceries",
  "meals",
  "purchases",
  "vacation",
  "retirement",
  "healthcare",
] as const;

export type ModuleSlotId = (typeof MODULE_SLOT_IDS)[number];

/** Lifecycle of a slot. Every slot ships as "empty". */
export type ModuleSlotStatus = "empty" | "in_design" | "in_build" | "live" | "paused";

/** Suggested build order (fill one at a time). Not a dependency constraint. */
export type FillPhase = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

/** Who may do what inside a slot. Both humans are admins with equal rights. */
export interface ModulePermissions {
  /** May open and read the slot. */
  view: PersonId[];
  /** May create/update/complete content in the slot. */
  update: PersonId[];
  /** May change the slot's config, layout and notification rules. */
  configure: PersonId[];
  /** Bots allowed to write into this slot through the Bot Hub (still audited). */
  botWriters: BotId[];
}

export type ThemeToken =
  | "coral"
  | "emerald"
  | "amber"
  | "sky"
  | "sunset"
  | "violet"
  | "teal"
  | "indigo";

export interface ModuleVisual {
  /** Emoji or SVG key used on the slot card and board rail. */
  icon: string;
  theme: ThemeToken;
  /** Short label for the board rail / mini-map on phones. */
  railLabel: string;
  /** Playful one-liner shown on an empty slot card. */
  emptyStateCopy: string;
}

export interface ModuleNotificationDefaults {
  /** Default Android channel for pushes originating in this slot. */
  defaultChannel: "urgent" | "morning_brief" | "gentle_nudge" | "approvals" | "bot_updates";
  /** Respect each person's quiet hours unless the push is urgent. */
  respectQuietHours: boolean;
}

/** Static description of a slot, mirrored in modules/<slot>.json. */
export interface ModuleSlotManifest {
  id: ModuleSlotId;
  title: string;
  description: string;
  status: ModuleSlotStatus;
  /** Position on the side-scrolling board (left to right). Editable by either admin. */
  boardOrder: number;
  suggestedFillPhase: FillPhase;
  visual: ModuleVisual;
  permissions: ModulePermissions;
  notifications: ModuleNotificationDefaults;
  /** Deep link opened by pushes and bots, e.g. opsalfamily://module/todos */
  deepLink: string;
  /** Mission Control v1 decks whose content will migrate into this slot. */
  migratesFromDecks: string[];
  /** Data owned elsewhere today (source of truth during migration). */
  currentSourceOfTruth: string[];
  /** Event types this slot may emit onto the Bot Hub (declared, not implemented). */
  emitsEvents: string[];
  /** Event types this slot may receive back from the Bot Hub. */
  acceptsEvents: string[];
  /** Contract version of the manifest format. */
  manifestVersion: 1;
}

// ---------------------------------------------------------------------------
// Plugin interface (what a future module implements when it is filled in)
// ---------------------------------------------------------------------------

export interface ModuleSummaryChip {
  label: string;
  value: string | number;
  tone?: "neutral" | "good" | "warn" | "alert";
}

/** Lightweight data a slot card shows on the board without opening the module. */
export interface ModuleCardSummary {
  slotId: ModuleSlotId;
  headline: string;
  chips: ModuleSummaryChip[];
  /** 0..1 progress for the playful progress ring, if meaningful. */
  progress?: number;
  updatedAt: string;
  updatedBy?: PersonId | BotId;
}

export interface ModuleHostContext {
  slotId: ModuleSlotId;
  /** Current signed-in person. */
  viewer: PersonId;
  apiBaseUrl: string;
  /** Publish an event onto the Bot Hub (goes through routing + approval gate). */
  emitEvent(eventType: string, payload: Record<string, unknown>): Promise<{ eventId: string }>;
}

/**
 * Every filled module exports one object of this shape. The shell never imports
 * module internals directly; it only talks through this interface, so slots can
 * be built, swapped, or paused independently.
 */
export interface ModulePlugin<TState = unknown> {
  manifest: ModuleSlotManifest;
  /** Load the module's board-card summary. */
  getCardSummary(ctx: ModuleHostContext): Promise<ModuleCardSummary>;
  /** Load the module's full state for its detail view. */
  loadState?(ctx: ModuleHostContext): Promise<TState>;
  /** Validate an inbound update before it is persisted and audited. */
  validateUpdate?(input: unknown): { ok: true } | { ok: false; errors: string[] };
  /** Lazy UI entry points (React components), kept optional so backend can import manifests safely. */
  ui?: {
    Card?: unknown;
    DetailView?: unknown;
    SettingsPanel?: unknown;
  };
}

/** Placeholder used for empty slots: renders the "coming soon" card, no logic. */
export interface EmptyModuleStub {
  manifest: ModuleSlotManifest;
  stub: true;
}

// ---------------------------------------------------------------------------
// The registry: 8 empty slots
// ---------------------------------------------------------------------------

const BOTH: PersonId[] = ["bruce", "summer"];

function perms(botWriters: BotId[]): ModulePermissions {
  return { view: BOTH, update: BOTH, configure: BOTH, botWriters };
}

export const MODULE_REGISTRY: Record<ModuleSlotId, ModuleSlotManifest> = {
  goals: {
    id: "goals",
    title: "Goals & Horizon",
    description: "Family goals, countdowns, and registration/planning deadlines.",
    status: "empty",
    boardOrder: 1,
    suggestedFillPhase: 5,
    visual: { icon: "🎯", theme: "sunset", railLabel: "Goals", emptyStateCopy: "Big goals will live here. Slot reserved." },
    permissions: perms(["chief-bot", "summer-boss-bot", "cal"]),
    notifications: { defaultChannel: "gentle_nudge", respectQuietHours: true },
    deepLink: "opsalfamily://module/goals",
    migratesFromDecks: ["horizon"],
    currentSourceOfTruth: ["Opsal Family Mission Control (Horizon Countdowns deck)"],
    emitsEvents: ["goal.deadline_approaching"],
    acceptsEvents: ["goal.updated"],
    manifestVersion: 1,
  },
  finance: {
    id: "finance",
    title: "Finance & Money Ladder",
    description: "Conscious Spending Plan, Monarch check-ins, budget lines, sinking funds.",
    status: "live",
    boardOrder: 2,
    suggestedFillPhase: 4,
    visual: { icon: "🪜", theme: "emerald", railLabel: "Money", emptyStateCopy: "The money ladder climbs here. Slot reserved." },
    permissions: perms(["ramit-bot", "cal", "chief-bot"]),
    notifications: { defaultChannel: "gentle_nudge", respectQuietHours: true },
    deepLink: "opsalfamily://module/finance",
    migratesFromDecks: ["money"],
    currentSourceOfTruth: ["Monarch Money", "Opsal Family Mission Control (Money Ladder deck)"],
    emitsEvents: ["finance.budget_line_changed"],
    acceptsEvents: ["finance.checkin_ready"],
    manifestVersion: 1,
  },
  homeschool: {
    id: "homeschool",
    title: "Homeschool Studio",
    description: "Kids' lessons, printable sheets, and weekly homeschool rhythm.",
    status: "live",
    boardOrder: 3,
    suggestedFillPhase: 6,
    visual: { icon: "🎨", theme: "sky", railLabel: "Studio", emptyStateCopy: "Learning adventures land here. Slot reserved." },
    permissions: perms(["homeschool-bot", "summer-boss-bot", "chief-bot"]),
    notifications: { defaultChannel: "gentle_nudge", respectQuietHours: true },
    deepLink: "opsalfamily://module/homeschool",
    migratesFromDecks: ["school"],
    currentSourceOfTruth: ["Summer's Homeschool 2026 Google Drive folder"],
    emitsEvents: ["homeschool.week_planned"],
    acceptsEvents: ["homeschool.sheets_ready"],
    manifestVersion: 1,
  },
  todos: {
    id: "todos",
    title: "Family To-Do List",
    description: "Shared family to-dos plus home and asset maintenance that surfaces when due.",
    status: "live",
    boardOrder: 4,
    suggestedFillPhase: 1,
    visual: { icon: "✅", theme: "coral", railLabel: "Wins", emptyStateCopy: "Today's doable wins show up here." },
    permissions: perms(["chief-bot", "summer-boss-bot", "cal", "mark", "maintenance"]),
    notifications: { defaultChannel: "gentle_nudge", respectQuietHours: true },
    deepLink: "opsalfamily://module/todos",
    migratesFromDecks: ["wins"],
    currentSourceOfTruth: ["Shared Google Sheet (Family To-Do List)", "Opsal Family Mission Control (Doable Wins deck)"],
    emitsEvents: ["todo.created", "todo.updated", "todo.completed", "todo.tagged"],
    acceptsEvents: ["todo.status_updated", "todo.suggested"],
    manifestVersion: 1,
  },
  groceries: {
    id: "groceries",
    title: "Grocery List",
    description: "Standalone grocery list grouped by store tag, with delivery or pickup per store.",
    status: "live",
    boardOrder: 5,
    suggestedFillPhase: 2,
    visual: { icon: "🛒", theme: "amber", railLabel: "Grocery", emptyStateCopy: "Add the next grocery run here." },
    permissions: perms(["summer-boss-bot", "chief-bot", "meal-bot", "cal"]),
    notifications: { defaultChannel: "gentle_nudge", respectQuietHours: true },
    deepLink: "opsalfamily://module/groceries",
    migratesFromDecks: [],
    currentSourceOfTruth: ["Opsal Family App grocery list"],
    emitsEvents: ["grocery.list_ready"],
    acceptsEvents: ["grocery.order_status"],
    manifestVersion: 1,
  },
  meals: {
    id: "meals",
    title: "Meal Planning",
    description: "Today's meals, MacroFactor targets, saved recipes, and a cooking view.",
    status: "live",
    boardOrder: 6,
    suggestedFillPhase: 2,
    visual: { icon: "🍽️", theme: "sunset", railLabel: "Meals", emptyStateCopy: "Today's meals land here." },
    permissions: perms(["meal-bot", "summer-boss-bot", "chief-bot", "cal"]),
    notifications: { defaultChannel: "gentle_nudge", respectQuietHours: true },
    deepLink: "opsalfamily://module/meals",
    migratesFromDecks: ["meals"],
    currentSourceOfTruth: ["Opsal Family App meal plan", "MacroFactor"],
    emitsEvents: ["meal.plan_day_due"],
    acceptsEvents: ["meal.plan_updated"],
    manifestVersion: 1,
  },
  purchases: {
    id: "purchases",
    title: "Buy & Sell",
    description: "MarkBot searches, found deals, sale listings, and price/pickup approvals.",
    status: "live",
    boardOrder: 7,
    suggestedFillPhase: 3,
    visual: { icon: "🏷️", theme: "violet", railLabel: "Buy/Sell", emptyStateCopy: "Buy and sell quests appear here. Slot reserved." },
    permissions: perms(["mark", "chief-bot", "summer-boss-bot"]),
    notifications: { defaultChannel: "bot_updates", respectQuietHours: true },
    deepLink: "opsalfamily://module/purchases",
    migratesFromDecks: ["horizon"],
    currentSourceOfTruth: ["Shared Google Sheet (Family To-Do List, Purchase Goals)"],
    emitsEvents: ["purchase.sell_requested", "purchase.buy_requested", "purchase.research_requested"],
    acceptsEvents: ["listing.drafted", "listing.posted", "listing.sold", "purchase.status_updated"],
    manifestVersion: 1,
  },
  vacation: {
    id: "vacation",
    title: "Trips & Experiences",
    description: "Six-month lookahead, yearly ambitions, travel budget, and weekly trip suggestions.",
    status: "live",
    boardOrder: 8,
    suggestedFillPhase: 7,
    visual: { icon: "🚐", theme: "teal", railLabel: "Trips", emptyStateCopy: "Trip maps unfold here. Slot reserved." },
    permissions: perms(["vacation-planner", "cal", "chief-bot"]),
    notifications: { defaultChannel: "gentle_nudge", respectQuietHours: true },
    deepLink: "opsalfamily://module/vacation",
    migratesFromDecks: ["horizon"],
    currentSourceOfTruth: ["Shared Google Calendar"],
    emitsEvents: ["trip.planning_started"],
    acceptsEvents: ["trip.itinerary_ready"],
    manifestVersion: 1,
  },
  retirement: {
    id: "retirement",
    title: "Freedom",
    description: "Calm retirement and financial independence check-in, separate from Goals.",
    status: "live",
    boardOrder: 9,
    suggestedFillPhase: 8,
    visual: { icon: "🌅", theme: "indigo", railLabel: "Freedom", emptyStateCopy: "The long road to freedom is charted here. Slot reserved." },
    permissions: perms(["ramit-bot", "chief-bot", "summer-boss-bot"]),
    notifications: { defaultChannel: "gentle_nudge", respectQuietHours: true },
    deepLink: "opsalfamily://module/retirement",
    migratesFromDecks: ["money"],
    currentSourceOfTruth: ["Monarch Money", "Retirement planning reports"],
    emitsEvents: ["retirement.milestone_reached"],
    acceptsEvents: ["retirement.projection_updated"],
    manifestVersion: 1,
  },
  healthcare: {
    id: "healthcare",
    title: "Family Healthcare Hub",
    description: "Health profiles, preventative care, custom vaccine plans, and insurance transition notes.",
    status: "live",
    boardOrder: 10,
    suggestedFillPhase: 9,
    visual: { icon: "🩺", theme: "violet", railLabel: "Health", emptyStateCopy: "Family health notes land here." },
    permissions: perms(["healthcare", "chief-bot", "summer-boss-bot"]),
    notifications: { defaultChannel: "gentle_nudge", respectQuietHours: true },
    deepLink: "opsalfamily://module/healthcare",
    migratesFromDecks: [],
    currentSourceOfTruth: ["Shared Google Drive Family Healthcare folder"],
    emitsEvents: ["health.visit_logged", "health.vaccine_updated"],
    acceptsEvents: ["health.appointment_needed"],
    manifestVersion: 1,
  },
};

export const MODULE_STUBS: Record<ModuleSlotId, EmptyModuleStub> = Object.fromEntries(
  MODULE_SLOT_IDS.map((id) => [id, { manifest: MODULE_REGISTRY[id], stub: true as const }]),
) as Record<ModuleSlotId, EmptyModuleStub>;

export function isModuleSlotId(value: string): value is ModuleSlotId {
  return (MODULE_SLOT_IDS as readonly string[]).includes(value);
}

export function listSlotsInBoardOrder(): ModuleSlotManifest[] {
  return MODULE_SLOT_IDS.map((id) => MODULE_REGISTRY[id]).sort((a, b) => a.boardOrder - b.boardOrder);
}
