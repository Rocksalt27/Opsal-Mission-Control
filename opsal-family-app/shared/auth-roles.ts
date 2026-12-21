/**
 * Opsal Family App — Identity, roles, admin authority, audit attribution
 * ---------------------------------------------------------------------
 * Bruce and Summer each have their own authenticated identity. Both hold the
 * SAME full-admin role: Summer can edit layout, module config, notification
 * rules, and content without waiting on Bruce, and vice versa.
 * Every change is attributed in the audit log.
 */

import type { BotId, ModuleSlotId, PersonId } from "./module-registry";

export type { PersonId } from "./module-registry";

export type Role = "admin";

export type ClientPlatform = "android" | "web_ipad" | "web_desktop" | "web_other";

export interface FamilyMember {
  id: PersonId;
  displayName: string;
  /** Login identifier (email or Google account). Filled at provisioning time. */
  loginHint?: string;
  role: Role;
  /** Both admins are equal; this flag is always true for family members. */
  fullAdmin: true;
  timezone: "America/Los_Angeles";
}

export const FAMILY_MEMBERS: Record<PersonId, FamilyMember> = {
  bruce: {
    id: "bruce",
    displayName: "Bruce",
    role: "admin",
    fullAdmin: true,
    timezone: "America/Los_Angeles",
  },
  summer: {
    id: "summer",
    displayName: "Summer",
    role: "admin",
    fullAdmin: true,
    timezone: "America/Los_Angeles",
  },
};

/** Fine-grained capabilities. Both admins have all of them. */
export type Capability =
  | "board.view"
  | "board.edit_layout"
  | "content.view"
  | "content.update"
  | "content.delete"
  | "module.configure"
  | "notifications.manage_rules"
  | "notifications.manage_own_devices"
  | "bots.manage_sources"
  | "bots.edit_routing_rules"
  | "bots.approve_dispatch"
  | "brief.manage"
  | "audit.view"
  | "members.manage_sessions";

export const ADMIN_CAPABILITIES: readonly Capability[] = [
  "board.view",
  "board.edit_layout",
  "content.view",
  "content.update",
  "content.delete",
  "module.configure",
  "notifications.manage_rules",
  "notifications.manage_own_devices",
  "bots.manage_sources",
  "bots.edit_routing_rules",
  "bots.approve_dispatch",
  "brief.manage",
  "audit.view",
  "members.manage_sessions",
];

export const ROLE_CAPABILITIES: Record<Role, readonly Capability[]> = {
  admin: ADMIN_CAPABILITIES,
};

export function hasCapability(person: PersonId, capability: Capability): boolean {
  return ROLE_CAPABILITIES[FAMILY_MEMBERS[person].role].includes(capability);
}

/** True when both people have identical capabilities (invariant for this app). */
export function adminsAreEqual(): boolean {
  const a = ROLE_CAPABILITIES[FAMILY_MEMBERS.bruce.role];
  const b = ROLE_CAPABILITIES[FAMILY_MEMBERS.summer.role];
  return a.length === b.length && a.every((c) => b.includes(c));
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export type AuthMethod = "passkey" | "google" | "magic_link";

export interface Session {
  id: string;
  personId: PersonId;
  deviceId?: string;
  platform: ClientPlatform;
  method: AuthMethod;
  issuedAt: string;
  expiresAt: string;
  revokedAt?: string;
}

// ---------------------------------------------------------------------------
// Audit trail
// ---------------------------------------------------------------------------

/** Who performed an action: a person, a bot, or the system scheduler. */
export type Actor =
  | { kind: "person"; personId: PersonId }
  | { kind: "bot"; botId: BotId; onBehalfOf?: PersonId }
  | { kind: "system"; component: "scheduler" | "bot-hub" | "push-dispatcher" | "migration" };

export type AuditAction =
  | "create"
  | "update"
  | "complete"
  | "delete"
  | "restore"
  | "reorder"
  | "configure"
  | "approve"
  | "reject"
  | "dispatch"
  | "login"
  | "logout";

export interface AuditEntry {
  id: string;
  at: string;
  actor: Actor;
  action: AuditAction;
  entityType:
    | "board_layout"
    | "module_slot"
    | "module_item"
    | "notification_rule"
    | "routing_rule"
    | "bot_dispatch"
    | "morning_brief"
    | "device"
    | "session";
  entityId: string;
  moduleSlot?: ModuleSlotId;
  /** Which surface the change came from. */
  via: ClientPlatform | "bot_webhook" | "bot_hub" | "scheduler";
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  summary: string;
}

/** Optimistic-concurrency marker so simultaneous edits by Bruce and Summer merge safely. */
export interface Versioned {
  version: number;
  updatedAt: string;
  updatedBy: Actor;
}
