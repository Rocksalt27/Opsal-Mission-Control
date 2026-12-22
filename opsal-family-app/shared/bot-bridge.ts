/**
 * Opsal Family App — Bot bridge & Morning Meeting Brief contracts
 * ---------------------------------------------------------------
 * How bots plug in: each bot is a registered "bot source" with its own
 * credential. Bots send events in through the webhook; the Bot Hub
 * (shared/event-bus.ts) routes, gates, and records them.
 *
 * Scratch Pad rule: Scratch Pad ideas never reach the board or become tasks
 * unless Bruce explicitly says "promote this".
 */

import type { BotId, ModuleSlotId } from "./module-registry";
import type { Actor, PersonId } from "./auth-roles";
import type { AutonomyTier } from "./event-bus";

export type BotStatus = "active" | "planned" | "private" | "retired";

export type BotTransport = "webhook_push" | "polling_pull" | "manual_relay";

export interface BotSource {
  id: BotId;
  displayName: string;
  owner: PersonId | "family";
  status: BotStatus;
  transport: BotTransport;
  /** Module slots this bot is allowed to write to. */
  writableSlots: ModuleSlotId[];
  /** Event type prefixes this bot may emit. */
  allowedEventTypes: string[];
  /** Highest autonomy this bot may act with by default. */
  defaultAutonomy: AutonomyTier;
  /** Reference to the secret name in the secret store; never the secret itself. */
  credentialRef?: string;
  notes?: string;
}

export const BOT_SOURCES: BotSource[] = [
  { id: "chief-bot", displayName: "Chief Bot", owner: "bruce", status: "active", transport: "webhook_push", writableSlots: ["todos", "goals", "purchases", "vacation", "finance", "retirement", "groceries", "meals", "homeschool", "healthcare"], allowedEventTypes: ["brief.", "todo.", "goal.", "purchase.", "bot.", "grocery.", "meal.", "homeschool.", "retirement.", "health.", "calendar."], defaultAutonomy: "prep_and_show" },
  { id: "summer-boss-bot", displayName: "Summer's Boss Bot", owner: "summer", status: "active", transport: "webhook_push", writableSlots: ["todos", "goals", "homeschool", "purchases", "groceries", "meals", "vacation", "retirement", "healthcare"], allowedEventTypes: ["brief.", "todo.", "goal.", "homeschool.", "purchase.", "grocery.", "meal.", "trip.", "retirement.", "health.", "calendar."], defaultAutonomy: "prep_and_show", notes: "Summer has full admin authority; changes she relays can be applied without separate approval from Bruce." },
  { id: "cal", displayName: "Cal", owner: "family", status: "active", transport: "webhook_push", writableSlots: ["todos", "groceries", "meals", "goals", "finance", "vacation"], allowedEventTypes: ["brief.", "todo.", "grocery.", "meal.", "calendar."], defaultAutonomy: "prep_and_show", notes: "Shared calendar, household lists, and money coaching." },
  { id: "meal-bot", displayName: "Meal Bot", owner: "family", status: "active", transport: "webhook_push", writableSlots: ["groceries", "meals"], allowedEventTypes: ["brief.", "meal.", "grocery."], defaultAutonomy: "prep_and_show" },
  { id: "ramit-bot", displayName: "Ramit Bot", owner: "family", status: "active", transport: "webhook_push", writableSlots: ["finance", "retirement"], allowedEventTypes: ["brief.", "finance.", "retirement."], defaultAutonomy: "prep_and_show" },
  { id: "homeschool-bot", displayName: "Homeschool Bot", owner: "summer", status: "active", transport: "webhook_push", writableSlots: ["homeschool"], allowedEventTypes: ["brief.", "homeschool."], defaultAutonomy: "prep_and_show" },
  { id: "mark", displayName: "Mark", owner: "family", status: "active", transport: "webhook_push", writableSlots: ["todos", "purchases"], allowedEventTypes: ["brief.", "todo.", "purchase.", "listing."], defaultAutonomy: "prep_and_show", notes: "Buying and selling. Cannot read Summer's Boss Bot chats, so route its to-dos through the shared Family To-Do List." },
  { id: "scratch-pad", displayName: "Scratch Pad", owner: "bruce", status: "private", transport: "manual_relay", writableSlots: [], allowedEventTypes: ["idea.promoted"], defaultAutonomy: "always_ask", notes: "Private riff space. Only emits idea.promoted after Bruce explicitly says \"promote this\"; then Bruce and Chief Bot decide together." },
  { id: "vacation-planner", displayName: "Vacation Planner", owner: "family", status: "planned", transport: "webhook_push", writableSlots: ["vacation"], allowedEventTypes: ["brief.", "trip."], defaultAutonomy: "prep_and_show" },
  { id: "maintenance", displayName: "Maintenance", owner: "family", status: "active", transport: "webhook_push", writableSlots: ["todos"], allowedEventTypes: ["brief.", "maintenance.", "todo.", "calendar."], defaultAutonomy: "prep_and_show" },
  { id: "healthcare", displayName: "Healthcare", owner: "family", status: "planned", transport: "webhook_push", writableSlots: ["todos", "goals", "healthcare"], allowedEventTypes: ["brief.", "health.", "appointment."], defaultAutonomy: "always_ask" },
  { id: "call-bot", displayName: "Call Bot", owner: "family", status: "planned", transport: "webhook_push", writableSlots: ["todos"], allowedEventTypes: ["call.", "appointment."], defaultAutonomy: "always_ask", notes: "Places phone calls on the family's behalf; always human-approved before dialing." },
];

// ---------------------------------------------------------------------------
// Webhook authentication
// ---------------------------------------------------------------------------

export interface BotWebhookAuthHeaders {
  /** Bot id, e.g. "mark". */
  "x-opsal-bot-id": string;
  /** Unix seconds when signed. Reject if older than 5 minutes. */
  "x-opsal-timestamp": string;
  /** hex HMAC-SHA256 of "<timestamp>.<raw body>" using the bot's secret. */
  "x-opsal-signature": string;
  /** Unique per request; replays are rejected. */
  "x-opsal-idempotency-key": string;
}

// ---------------------------------------------------------------------------
// Morning Meeting Brief
// ---------------------------------------------------------------------------

export type BriefSectionKind =
  | "today_top_wins"
  | "decisions_waiting"
  | "approvals_pending"
  | "horizon_deadlines"
  | "meals_today"
  | "groceries"
  | "homeschool"
  | "money"
  | "bot_status"
  | "calendar";

export interface SpecialistStandupItem {
  title: string;
  detail?: string;
  moduleSlot?: ModuleSlotId;
  dueDate?: string;
  owner?: PersonId | BotId;
  waitingOn?: PersonId;
  deepLink?: string;
}

/** One specialist bot's pre-6:00 AM PT standup submission. */
export interface SpecialistStandupSubmission {
  botId: BotId;
  /** Local date the brief is for, YYYY-MM-DD. */
  briefDate: string;
  submittedAt: string;
  sections: Partial<Record<BriefSectionKind, SpecialistStandupItem[]>>;
  /** Optional 1–2 line summary (Mark's standup is 2 lines). */
  shortSummary?: string[];
  /** Nothing to report is valid; silence is not treated as failure. */
  nothingToReport?: boolean;
}

export type BriefStatus = "collecting" | "assembled" | "published" | "failed";

export interface MorningBriefSection {
  kind: BriefSectionKind;
  title: string;
  items: SpecialistStandupItem[];
  contributedBy: BotId[];
}

export interface MorningBrief {
  id: string;
  briefDate: string;
  status: BriefStatus;
  /** Target: assembled and pushed before 06:00 America/Los_Angeles. */
  targetPublishLocalTime: "06:00";
  timezone: "America/Los_Angeles";
  sections: MorningBriefSection[];
  /** Which specialist submissions arrived, and which were missing. */
  receivedFrom: BotId[];
  missingFrom: BotId[];
  /** Phone-first short text version (2–5 lines). */
  shortText: string;
  /** Optional ~60-second voice brief. */
  voice?: {
    script: string;
    audioUrl?: string;
    durationSeconds?: number;
    status: "pending" | "ready" | "failed";
  };
  assembledBy: Actor;
  publishedAt?: string;
  acknowledgedBy: PersonId[];
}

export interface MorningBriefSchedule {
  timezone: "America/Los_Angeles";
  /** Specialists submit standups by this local time. */
  standupDeadline: "05:30";
  /** Brief assembled by this time. */
  assembleAt: "05:45";
  /** Push delivered by this time. */
  publishBy: "06:00";
  expectedSpecialists: BotId[];
}

export const DEFAULT_BRIEF_SCHEDULE: MorningBriefSchedule = {
  timezone: "America/Los_Angeles",
  standupDeadline: "05:30",
  assembleAt: "05:45",
  publishBy: "06:00",
  expectedSpecialists: ["cal", "meal-bot", "ramit-bot", "homeschool-bot", "mark", "summer-boss-bot", "chief-bot"],
};
