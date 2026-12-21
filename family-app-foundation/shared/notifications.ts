/**
 * Opsal Family App — Android push notification contract (day one)
 * ---------------------------------------------------------------
 * Delivery: Firebase Cloud Messaging (FCM HTTP v1) -> Google Play services on
 * each Pixel. Works for sideloaded APKs (no Play Store listing required).
 * Web push for iPad/Lenovo is optional later and uses the same payload shape.
 */

import type { BotId, ModuleSlotId } from "./module-registry";
import type { PersonId } from "./auth-roles";

// ---------------------------------------------------------------------------
// Channels (Android notification channels; user-visible in system settings)
// ---------------------------------------------------------------------------

export type NotificationChannelId =
  | "urgent"
  | "approvals"
  | "morning_brief"
  | "bot_updates"
  | "gentle_nudge";

export type AndroidImportance = "high" | "default" | "low";

export interface NotificationChannel {
  id: NotificationChannelId;
  name: string;
  description: string;
  importance: AndroidImportance;
  sound: "default" | "alert" | "soft" | "none";
  vibration: boolean;
  /** Heads-up banner on the lock screen. */
  headsUp: boolean;
  /** Whether quiet hours can hold this channel. */
  bypassQuietHours: boolean;
  /** Lock-screen visibility. Family details stay private by default. */
  lockScreenVisibility: "private" | "public";
}

export const NOTIFICATION_CHANNELS: Record<NotificationChannelId, NotificationChannel> = {
  urgent: {
    id: "urgent",
    name: "Urgent",
    description: "Time-critical family alerts that should reach you right away.",
    importance: "high",
    sound: "alert",
    vibration: true,
    headsUp: true,
    bypassQuietHours: true,
    lockScreenVisibility: "private",
  },
  approvals: {
    id: "approvals",
    name: "Approvals",
    description: "A bot prepared something that needs a yes or no (prep & show / always ask).",
    importance: "high",
    sound: "default",
    vibration: true,
    headsUp: true,
    bypassQuietHours: false,
    lockScreenVisibility: "private",
  },
  morning_brief: {
    id: "morning_brief",
    name: "Morning Meeting Brief",
    description: "The daily unified brief, ready before 6:00 AM PT.",
    importance: "default",
    sound: "soft",
    vibration: false,
    headsUp: false,
    bypassQuietHours: false,
    lockScreenVisibility: "private",
  },
  bot_updates: {
    id: "bot_updates",
    name: "Bot updates",
    description: "Status flowing back from bots (listing posted, appointment booked, and so on).",
    importance: "default",
    sound: "default",
    vibration: true,
    headsUp: false,
    bypassQuietHours: false,
    lockScreenVisibility: "private",
  },
  gentle_nudge: {
    id: "gentle_nudge",
    name: "Gentle nudges",
    description: "Low-pressure reminders and 1–2 doable wins.",
    importance: "low",
    sound: "none",
    vibration: false,
    headsUp: false,
    bypassQuietHours: false,
    lockScreenVisibility: "private",
  },
};

// ---------------------------------------------------------------------------
// Device registration
// ---------------------------------------------------------------------------

export interface DeviceRegistration {
  deviceId: string;
  owner: PersonId;
  platform: "android" | "web";
  /** FCM registration token from the Capacitor PushNotifications plugin. */
  pushToken: string;
  appVersion: string;
  osVersion?: string;
  deviceModel?: string;
  /** Channels the person left enabled on this device. */
  enabledChannels: NotificationChannelId[];
  registeredAt: string;
  lastSeenAt: string;
  /** Set when FCM reports UNREGISTERED / invalid token; stop sending. */
  invalidatedAt?: string;
}

// ---------------------------------------------------------------------------
// Deep links
// ---------------------------------------------------------------------------

export const DEEP_LINK_SCHEME = "opsalfamily";
/** HTTPS fallback host for verified Android App Links (set when hosting is chosen). */
export const APP_LINK_HOST_PLACEHOLDER = "family-app.example.invalid";

export type DeepLinkTarget =
  | { kind: "board" }
  | { kind: "module"; slotId: ModuleSlotId; itemId?: string }
  | { kind: "morning_brief"; briefDate: string }
  | { kind: "approval"; dispatchId: string }
  | { kind: "dispatch"; dispatchId: string };

export function buildDeepLink(target: DeepLinkTarget): string {
  const s = DEEP_LINK_SCHEME + "://";
  switch (target.kind) {
    case "board":
      return s + "board";
    case "module":
      return s + "module/" + target.slotId + (target.itemId ? "/item/" + encodeURIComponent(target.itemId) : "");
    case "morning_brief":
      return s + "brief/" + target.briefDate;
    case "approval":
      return s + "approval/" + encodeURIComponent(target.dispatchId);
    case "dispatch":
      return s + "dispatch/" + encodeURIComponent(target.dispatchId);
  }
}

// ---------------------------------------------------------------------------
// Payload
// ---------------------------------------------------------------------------

export type PushPriority = "urgent" | "normal" | "low";

export interface PushAction {
  id: "approve" | "reject" | "open" | "snooze" | "mark_done";
  label: string;
}

export interface PushPayload {
  notificationId: string;
  channel: NotificationChannelId;
  priority: PushPriority;
  title: string;
  body: string;
  /** Where tapping opens the app. */
  deepLink: string;
  moduleSlot?: ModuleSlotId;
  /** Groups related updates (e.g., one thread per Bot Hub correlation). */
  threadId?: string;
  correlationId?: string;
  sourceBot?: BotId;
  actions?: PushAction[];
  /** ISO time after which the push is stale and should not be delivered. */
  expiresAt?: string;
  /** Collapse key so repeated status updates replace, not stack. */
  collapseKey?: string;
  createdAt: string;
}

/**
 * FCM "data" messages carry only strings. The backend serializes PushPayload
 * into data fields; the Android app renders it with the matching channel so
 * channel settings and quiet hours are honored even when the app is closed.
 */
export type FcmDataMessage = Record<string, string>;

// ---------------------------------------------------------------------------
// Quiet hours
// ---------------------------------------------------------------------------

export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export interface QuietHoursWindow {
  days: Weekday[];
  /** Local 24h time, "HH:MM". May cross midnight (e.g., 21:30 -> 06:00). */
  start: string;
  end: string;
}

export type QuietHoursBehavior = "hold_until_end" | "deliver_silently" | "drop_if_stale";

export interface QuietHoursPolicy {
  personId: PersonId;
  enabled: boolean;
  timezone: "America/Los_Angeles";
  windows: QuietHoursWindow[];
  behavior: QuietHoursBehavior;
  /** Channels allowed through (defaults to ["urgent"]). */
  allowChannels: NotificationChannelId[];
  /**
   * Bruce works 24-hour shifts (7 AM to 7 AM every 4th day). Optional
   * shift-aware windows can be layered on top without changing the schema.
   */
  shiftAware?: boolean;
}

export const DEFAULT_QUIET_HOURS: Record<PersonId, QuietHoursPolicy> = {
  bruce: {
    personId: "bruce",
    enabled: true,
    timezone: "America/Los_Angeles",
    windows: [{ days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], start: "21:30", end: "06:00" }],
    behavior: "hold_until_end",
    allowChannels: ["urgent"],
  },
  summer: {
    personId: "summer",
    enabled: true,
    timezone: "America/Los_Angeles",
    windows: [{ days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], start: "21:30", end: "06:00" }],
    behavior: "hold_until_end",
    allowChannels: ["urgent"],
  },
};

export type DeliveryDecision =
  | { deliver: true; silent: boolean }
  | { deliver: false; reason: "held_for_quiet_hours" | "dropped_stale" | "channel_disabled"; deliverAfter?: string };

// ---------------------------------------------------------------------------
// Notification rules (admin-editable by either Bruce or Summer)
// ---------------------------------------------------------------------------

export interface NotificationRule {
  id: string;
  name: string;
  enabled: boolean;
  /** Event type on the Bot Hub / board that triggers this rule. */
  triggerEventType: string;
  moduleSlot?: ModuleSlotId;
  channel: NotificationChannelId;
  recipients: PersonId[] | "both" | "actor_only" | "other_person";
  /** Optional template with {placeholders}. */
  titleTemplate: string;
  bodyTemplate: string;
  deepLinkTarget?: DeepLinkTarget;
  updatedBy?: PersonId;
  updatedAt?: string;
}
