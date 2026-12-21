/**
 * Opsal Family App — Bot Hub Message Bus contract
 * ------------------------------------------------
 * The family app is the hub: app events and to-dos flow IN, routing rules pick
 * the right bot, the autonomy gate decides whether a human must approve, the
 * hub dispatches OUT to the bot, and bot results/status flow BACK to the shared
 * board and to push notifications for Bruce and Summer.
 *
 * Types + default routing rules only. No dispatcher implementation yet.
 */

import type { BotId, ModuleSlotId } from "./module-registry";
import type { Actor, PersonId } from "./auth-roles";

// ---------------------------------------------------------------------------
// Autonomy (3-tier: do it / prep and show / always ask)
// ---------------------------------------------------------------------------

export type AutonomyTier =
  /** "Do it": the bot may act without asking. */
  | "auto"
  /** "Prep & show": the bot prepares the result; a human approves before it takes effect externally. */
  | "prep_and_show"
  /** "Always ask": a human must approve before the bot acts at all. */
  | "always_ask";

export const AUTONOMY_TIERS: readonly AutonomyTier[] = ["auto", "prep_and_show", "always_ask"];

/** Who may approve. Both admins may approve; some actions may require the person concerned. */
export type ApprovalPolicy = "either_admin" | "both_admins" | "affected_person" | "bruce_only" | "summer_only";

export interface ApprovalDecision {
  dispatchId: string;
  decidedBy: PersonId;
  decision: "approve" | "reject" | "request_changes";
  note?: string;
  decidedAt: string;
  decidedVia: "android" | "web" | "voice" | "slack";
}

// ---------------------------------------------------------------------------
// Event envelope
// ---------------------------------------------------------------------------

export type EventDirection = "inbound_to_hub" | "outbound_to_bot" | "bot_result" | "internal";

export type EventStatus =
  | "received"
  | "routed"
  | "unrouted"
  | "processed"
  | "ignored"
  | "rejected"
  | "failed";

export type EventSource =
  | { kind: "app"; personId: PersonId; surface: "android" | "web" }
  | { kind: "bot"; botId: BotId }
  | { kind: "system"; component: "scheduler" | "bot-hub" | "migration" };

export interface EventEnvelope<TPayload = Record<string, unknown>> {
  /** Unique event id (UUID). */
  id: string;
  /** Dotted event type, e.g. "purchase.sell_requested". */
  type: string;
  source: EventSource;
  /** Module slot the event belongs to, if any. */
  moduleSlot?: ModuleSlotId;
  payload: TPayload;
  /** Who initiated the underlying action (attributed in the audit log). */
  actor: Actor;
  /** Autonomy requested/allowed for handling this event. */
  autonomyTier: AutonomyTier;
  /** Ties together an event, its dispatches, chained handoffs, and results. */
  correlationId: string;
  /** For chained handoffs: the event that caused this one. */
  causationId?: string;
  direction: EventDirection;
  status: EventStatus;
  tags: string[];
  /** Idempotency key from the sender; duplicates are dropped. */
  idempotencyKey?: string;
  occurredAt: string;
  receivedAt: string;
  schemaVersion: 1;
}

// ---------------------------------------------------------------------------
// Routing rules registry
// ---------------------------------------------------------------------------

export interface RoutingMatch {
  /** Exact types ("todo.created") or prefix wildcards ("listing.*"). */
  eventTypes: string[];
  /** All listed tags must be present (optional). */
  allTags?: string[];
  /** At least one listed tag must be present (optional). */
  anyTags?: string[];
  moduleSlots?: ModuleSlotId[];
  /** Only match events from these sources (optional). */
  sourceBots?: BotId[];
  /** Simple payload equality checks, e.g. { "action": "sell" }. */
  payloadEquals?: Record<string, string | number | boolean>;
}

export type RouteTarget =
  | { kind: "bot"; botId: BotId }
  /** Hand to humans on the board instead of a bot. */
  | { kind: "board"; notify: PersonId[] | "both" }
  /** Morning brief collector. */
  | { kind: "brief_collector" };

export interface RoutingRule {
  id: string;
  name: string;
  enabled: boolean;
  /** Lower runs first; first matching rule wins unless continueMatching is true. */
  priority: number;
  match: RoutingMatch;
  target: RouteTarget;
  autonomyTier: AutonomyTier;
  approvalPolicy?: ApprovalPolicy;
  continueMatching?: boolean;
  /** Guard for bot-to-bot chains to prevent loops. */
  maxChainDepth?: number;
  notes?: string;
  updatedBy?: PersonId;
  updatedAt?: string;
}

// ---------------------------------------------------------------------------
// Dispatch lifecycle
// ---------------------------------------------------------------------------

export type DispatchStatus =
  | "queued"
  | "awaiting_approval"
  | "approved"
  | "rejected"
  | "dispatched"
  | "in_progress"
  | "completed"
  | "failed"
  | "cancelled"
  | "expired";

export const DISPATCH_TRANSITIONS: Record<DispatchStatus, readonly DispatchStatus[]> = {
  queued: ["awaiting_approval", "dispatched", "cancelled"],
  awaiting_approval: ["approved", "rejected", "expired", "cancelled"],
  approved: ["dispatched", "cancelled"],
  dispatched: ["in_progress", "awaiting_approval", "completed", "failed", "cancelled"],
  in_progress: ["in_progress", "awaiting_approval", "completed", "failed", "cancelled"],
  rejected: [],
  completed: [],
  failed: ["queued"],
  cancelled: [],
  expired: [],
};

export function canTransition(from: DispatchStatus, to: DispatchStatus): boolean {
  return DISPATCH_TRANSITIONS[from].includes(to);
}

/** Initial status after routing, based on autonomy tier. */
export function initialDispatchStatus(tier: AutonomyTier): DispatchStatus {
  return tier === "always_ask" ? "awaiting_approval" : "queued";
}

export interface DispatchStatusChange {
  from: DispatchStatus;
  to: DispatchStatus;
  at: string;
  by: Actor;
  note?: string;
}

export interface BotDispatch {
  id: string;
  eventId: string;
  correlationId: string;
  routingRuleId: string;
  targetBot: BotId;
  /** Depth in a bot-to-bot chain (0 = started by app or human). */
  chainDepth: number;
  parentDispatchId?: string;
  autonomyTier: AutonomyTier;
  approvalPolicy?: ApprovalPolicy;
  status: DispatchStatus;
  /** The instruction/payload handed to the bot. */
  instruction: Record<string, unknown>;
  /** Prepared output shown to humans for prep & show approvals. */
  preparedResult?: Record<string, unknown>;
  approvals: ApprovalDecision[];
  attempts: number;
  history: DispatchStatusChange[];
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  error?: string;
}

/** Status/result a bot reports back to the hub. */
export interface BotResultReport {
  dispatchId: string;
  botId: BotId;
  correlationId: string;
  status: Extract<DispatchStatus, "in_progress" | "completed" | "failed">;
  /** For prep & show: result is prepared and awaits approval before external effect. */
  awaitingHumanReview?: boolean;
  summary: string;
  result?: Record<string, unknown>;
  /** Board writes the bot proposes (applied if allowed, otherwise queued for approval). */
  boardUpdates?: BoardWriteProposal[];
  /** Follow-up event to chain to another bot (e.g., healthcare -> call bot). */
  followUpEvent?: { type: string; moduleSlot?: ModuleSlotId; payload: Record<string, unknown>; tags?: string[] };
  reportedAt: string;
}

export interface BoardWriteProposal {
  moduleSlot: ModuleSlotId;
  operation: "create" | "update" | "complete" | "append_status";
  itemId?: string;
  fields: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Example payload shapes for the two canonical flows
// ---------------------------------------------------------------------------

export interface SellItemPayload {
  todoId?: string;
  itemName: string;
  askingPriceUsd?: number;
  marketplace: "facebook_marketplace" | "other";
  detailsReady: boolean;
}

export interface ListingStatusPayload {
  todoId?: string;
  itemName: string;
  listingStatus: "drafted" | "posted" | "inquiry" | "pickup_scheduled" | "sold" | "delisted";
  listingUrl?: string;
  soldPriceUsd?: number;
}

export interface AppointmentNeededPayload {
  patient: string;
  provider: string;
  reason: string;
  preferredDates: string[];
  flaggedBy: BotId;
}

export interface AppointmentBookedPayload {
  patient: string;
  provider: string;
  appointmentAt: string;
  confirmationNumber?: string;
  callRecordingRef?: string;
}

// ---------------------------------------------------------------------------
// Default routing rules
// ---------------------------------------------------------------------------

export const DEFAULT_ROUTING_RULES: RoutingRule[] = [
  {
    id: "route-sell-to-mark",
    name: "Sell requests go to Mark",
    enabled: true,
    priority: 10,
    match: {
      eventTypes: ["purchase.sell_requested", "todo.created", "todo.tagged"],
      anyTags: ["sell", "marketplace", "facebook_marketplace"],
    },
    target: { kind: "bot", botId: "mark" },
    autonomyTier: "prep_and_show",
    approvalPolicy: "either_admin",
    notes: "Mark drafts the listing; posting publicly requires a human yes.",
  },
  {
    id: "route-buy-to-mark",
    name: "Buy/research requests go to Mark",
    enabled: true,
    priority: 20,
    match: { eventTypes: ["purchase.buy_requested", "purchase.research_requested"] },
    target: { kind: "bot", botId: "mark" },
    autonomyTier: "prep_and_show",
    approvalPolicy: "either_admin",
  },
  {
    id: "route-mark-listing-status",
    name: "Mark listing/sale status flows back to the board",
    enabled: true,
    priority: 10,
    match: { eventTypes: ["listing.*", "purchase.status_updated"], sourceBots: ["mark"] },
    target: { kind: "board", notify: "both" },
    autonomyTier: "auto",
    notes: "Status updates are informational board writes; notify both with bot_updates pushes.",
  },
  {
    id: "route-health-appointment-needed",
    name: "Healthcare flags needed appointment -> Call Bot (always ask)",
    enabled: true,
    priority: 10,
    match: { eventTypes: ["health.appointment_needed", "appointment.needed"], sourceBots: ["healthcare"] },
    target: { kind: "bot", botId: "call-bot" },
    autonomyTier: "always_ask",
    approvalPolicy: "either_admin",
    maxChainDepth: 3,
    notes: "Human picks/confirms the date and approves before Call Bot dials the office.",
  },
  {
    id: "route-appointment-booked",
    name: "Booking confirmation flows back to the board",
    enabled: true,
    priority: 10,
    match: { eventTypes: ["appointment.booked", "call.completed"], sourceBots: ["call-bot"] },
    target: { kind: "board", notify: "both" },
    autonomyTier: "auto",
  },
  {
    id: "route-meals-to-meal-bot",
    name: "Meal plan day due goes to Meal Bot",
    enabled: true,
    priority: 30,
    match: { eventTypes: ["meal.plan_day_due"] },
    target: { kind: "bot", botId: "meal-bot" },
    autonomyTier: "prep_and_show",
  },
  {
    id: "route-homeschool-to-homeschool-bot",
    name: "Homeschool prep requests go to Homeschool Bot",
    enabled: true,
    priority: 30,
    match: { eventTypes: ["homeschool.*"], moduleSlots: ["homeschool"] },
    target: { kind: "bot", botId: "homeschool-bot" },
    autonomyTier: "prep_and_show",
  },
  {
    id: "route-trip-to-vacation-planner",
    name: "Trip planning goes to Vacation Planner (future bot)",
    enabled: false,
    priority: 30,
    match: { eventTypes: ["trip.planning_started"] },
    target: { kind: "bot", botId: "vacation-planner" },
    autonomyTier: "prep_and_show",
  },
  {
    id: "route-maintenance-to-maintenance-bot",
    name: "Home maintenance to-dos go to Maintenance (future bot)",
    enabled: false,
    priority: 30,
    match: { eventTypes: ["todo.created", "todo.tagged"], anyTags: ["maintenance"], moduleSlots: ["todos"] },
    target: { kind: "bot", botId: "maintenance" },
    autonomyTier: "prep_and_show",
  },
  {
    id: "route-brief-standup",
    name: "Specialist standups go to the Morning Brief collector",
    enabled: true,
    priority: 5,
    match: { eventTypes: ["brief.standup_submitted"] },
    target: { kind: "brief_collector" },
    autonomyTier: "auto",
  },
  {
    id: "route-scratch-pad-promoted",
    name: "Promoted Scratch Pad ideas go to the board for Bruce + Chief Bot review",
    enabled: true,
    priority: 5,
    match: { eventTypes: ["idea.promoted"], sourceBots: ["scratch-pad"] },
    target: { kind: "board", notify: ["bruce"] },
    autonomyTier: "always_ask",
    approvalPolicy: "bruce_only",
    notes: "Only fires after Bruce explicitly says \"promote this\".",
  },
];

// ---------------------------------------------------------------------------
// Matching helper (pure; reference logic for the future dispatcher)
// ---------------------------------------------------------------------------

function typeMatches(pattern: string, type: string): boolean {
  if (pattern === "*") return true;
  if (pattern.endsWith(".*")) return type.startsWith(pattern.slice(0, -1));
  return pattern === type;
}

export function ruleMatches(rule: RoutingRule, event: EventEnvelope): boolean {
  if (!rule.enabled) return false;
  const m = rule.match;
  if (!m.eventTypes.some((p) => typeMatches(p, event.type))) return false;
  if (m.allTags && !m.allTags.every((t) => event.tags.includes(t))) return false;
  if (m.anyTags && !m.anyTags.some((t) => event.tags.includes(t))) return false;
  if (m.moduleSlots && (!event.moduleSlot || !m.moduleSlots.includes(event.moduleSlot))) return false;
  if (m.sourceBots && (event.source.kind !== "bot" || !m.sourceBots.includes(event.source.botId))) return false;
  if (m.payloadEquals) {
    for (const [k, v] of Object.entries(m.payloadEquals)) {
      if (event.payload[k] !== v) return false;
    }
  }
  return true;
}

export function routeEvent(event: EventEnvelope, rules: RoutingRule[] = DEFAULT_ROUTING_RULES): RoutingRule[] {
  const sorted = [...rules].sort((a, b) => a.priority - b.priority);
  const hits: RoutingRule[] = [];
  for (const rule of sorted) {
    if (!ruleMatches(rule, event)) continue;
    hits.push(rule);
    if (!rule.continueMatching) break;
  }
  return hits;
}
