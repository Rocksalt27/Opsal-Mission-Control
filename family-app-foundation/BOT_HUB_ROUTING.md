# Bot Hub Routing Layer

The Opsal Family App acts as a **bot hub**: a routing layer and message bus where family to-do items and app events are dispatched automatically to the right bot, and bot results and status updates flow back to the shared board for both Bruce and Summer.

Typed contract: [`shared/event-bus.ts`](shared/event-bus.ts) · Tables: [`backend/schema.sql`](backend/schema.sql) · Endpoints: [`backend/api-contract.yaml`](backend/api-contract.yaml)

Foundation only: this defines the contracts, rules, and lifecycle. No dispatcher is implemented yet.

---

## 1. Flow

```mermaid
flowchart LR
  IN["App events in<br/>(to-do created/tagged,<br/>button tap, schedule)"] --> BUS["bus_events<br/>(event envelope)"]
  BIN["Bot events in<br/>(signed webhook)"] --> BUS
  BUS --> RULES{"Routing rules<br/>event type · tags · slot · source bot"}
  RULES -- "no match" --> UNR["status = unrouted<br/>stays on board"]
  RULES -- "target: board" --> WB["Board write-back"]
  RULES -- "target: brief" --> BC["Morning Brief collector"]
  RULES -- "target: bot" --> GATE{"Autonomy gate"}
  GATE -- "auto" --> Q["queued"]
  GATE -- "prep & show" --> Q
  GATE -- "always ask" --> AA["awaiting_approval"]
  AA -- "approved" --> Q
  AA -- "rejected / expired" --> END1["rejected / expired"]
  Q --> D["dispatched"] --> IP["in_progress"]
  IP -- "prep & show result" --> RV["awaiting_approval<br/>(review prepared result)"]
  RV -- "approved" --> D
  IP --> C["completed"]
  IP --> F["failed"]
  F -- "retry" --> Q
  C --> WB
  WB --> BRD["Shared board<br/>(module slot item)"]
  WB --> PUSH["Push: bot_updates / approvals<br/>to Bruce & Summer"]
  C -- "followUpEvent" --> BUS
```

## 2. Event envelope

| Field | Type | Meaning |
|---|---|---|
| `id` | UUID | Unique event id |
| `type` | string | Dotted type, e.g. `purchase.sell_requested`, `health.appointment_needed`, `listing.sold` |
| `source` | object | `{kind: "app", personId, surface}`, `{kind: "bot", botId}`, or `{kind: "system", component}` |
| `moduleSlot` | slot id? | `goals`, `finance`, `homeschool`, `todos`, `groceries`, `purchases`, `vacation`, `retirement` |
| `payload` | object | Event-specific data |
| `actor` | Actor | Person, bot (optionally on behalf of a person), or system; copied to the audit log |
| `autonomyTier` | enum | `auto`, `prep_and_show`, `always_ask` |
| `correlationId` | UUID | Groups the whole conversation: original event, dispatches, chains, results, pushes |
| `status` | enum | `received`, `routed`, `unrouted`, `processed`, `ignored`, `rejected`, `failed` |
| `causationId` | UUID? | Parent event for chained handoffs |
| `direction` | enum | `inbound_to_hub`, `outbound_to_bot`, `bot_result`, `internal` |
| `tags` | string[] | Routing hints, e.g. `sell`, `marketplace`, `maintenance` |
| `idempotencyKey` | string? | Drops duplicate deliveries |
| `occurredAt`, `receivedAt` | timestamps | |
| `schemaVersion` | 1 | Envelope version |

Example — a sell to-do enters the hub:

```json
{
  "id": "5f0c2a4e-1111-4a6b-9d0e-000000000001",
  "type": "todo.tagged",
  "source": { "kind": "app", "personId": "summer", "surface": "android" },
  "moduleSlot": "purchases",
  "payload": { "todoId": "todo-peloton", "itemName": "Peloton", "askingPriceUsd": 275, "marketplace": "facebook_marketplace", "detailsReady": true },
  "actor": { "kind": "person", "personId": "summer" },
  "autonomyTier": "prep_and_show",
  "correlationId": "c0rr-0000-0000-0000-000000000001",
  "direction": "inbound_to_hub",
  "status": "received",
  "tags": ["sell", "facebook_marketplace"],
  "occurredAt": "2026-12-21T12:00:00-08:00",
  "receivedAt": "2026-12-21T12:00:01-08:00",
  "schemaVersion": 1
}
```

## 3. Routing rules registry

A rule = **match** + **target** + **autonomy tier** (+ approval policy). Rules are evaluated by ascending `priority`; the first match wins unless `continueMatching` is true. Either admin can add, edit, enable, or disable rules; changes are audited.

Match fields: `eventTypes` (exact or `prefix.*`), `allTags`, `anyTags`, `moduleSlots`, `sourceBots`, `payloadEquals`.
Targets: `{kind: "bot", botId}`, `{kind: "board", notify}`, `{kind: "brief_collector"}`.

Default rules (seeded in `schema.sql`, defined in `DEFAULT_ROUTING_RULES`):

| Rule | Matches | Target | Autonomy | Enabled |
|---|---|---|---|---|
| `route-sell-to-mark` | `purchase.sell_requested`, `todo.created`, `todo.tagged` with tag sell/marketplace | Mark | prep & show | yes |
| `route-buy-to-mark` | `purchase.buy_requested`, `purchase.research_requested` | Mark | prep & show | yes |
| `route-mark-listing-status` | `listing.*`, `purchase.status_updated` from Mark | Board (notify both) | auto | yes |
| `route-health-appointment-needed` | `health.appointment_needed`, `appointment.needed` from Healthcare | Call Bot | always ask | yes |
| `route-appointment-booked` | `appointment.booked`, `call.completed` from Call Bot | Board (notify both) | auto | yes |
| `route-meals-to-meal-bot` | `meal.plan_day_due` | Meal Bot | prep & show | yes |
| `route-homeschool-to-homeschool-bot` | `homeschool.*` in `homeschool` | Homeschool Bot | prep & show | yes |
| `route-trip-to-vacation-planner` | `trip.planning_started` | Vacation Planner | prep & show | no (future bot) |
| `route-maintenance-to-maintenance-bot` | to-dos tagged maintenance | Maintenance | prep & show | no (future bot) |
| `route-brief-standup` | `brief.standup_submitted` | Brief collector | auto | yes |
| `route-scratch-pad-promoted` | `idea.promoted` from Scratch Pad | Board (notify Bruce) | always ask (Bruce only) | yes |

**Bot-to-bot chained handoffs.** A bot result may include `followUpEvent`. The hub records it as a new event with the same `correlationId`, `causationId` = the result event, and `chainDepth + 1`, then routes it normally. Healthcare → Call Bot is the canonical chain. If `chainDepth` exceeds the rule's `maxChainDepth` (default 3), the chain stops and both admins are notified, which prevents loops.

**Unrouted events** stay visible on the board in their slot; nothing is lost and no bot acts.

## 4. Autonomy and approval gate (3 tiers)

| Tier | Meaning | Gate behavior | Typical use |
|---|---|---|---|
| `auto` ("do it") | Bot may act without asking | Dispatch immediately | Internal board status write-backs |
| `prep_and_show` | Bot prepares; human approves before external effect | Dispatch to prepare; result parks for review; approval releases the external step | Mark drafts a listing; Meal Bot proposes day 15 |
| `always_ask` | Human approves before the bot acts at all | Dispatch starts `awaiting_approval` | Call Bot dialing an office; promoted Scratch Pad ideas |

Approval policies: `either_admin` (default; Bruce or Summer), `both_admins`, `affected_person`, `bruce_only`, `summer_only`. Approvals arrive as `approvals` pushes that deep-link to `opsalfamily://approval/{dispatchId}`, and also appear in the approvals tray on the board. An approval can carry a `chosenOption` (for example, the appointment date). Unanswered approvals expire (`approval_expires_at`).

Standing family rules the gate respects:
- Summer has full admin authority; her relayed changes and approvals do not wait on Bruce.
- Posting, calling, messaging, and buying are external actions and default to human approval.
- Scratch Pad content only enters the hub after Bruce says "promote this".

## 5. Dispatch lifecycle

```mermaid
stateDiagram-v2
  [*] --> queued: auto / prep & show
  [*] --> awaiting_approval: always ask
  queued --> awaiting_approval: prep & show result needs review
  queued --> dispatched
  awaiting_approval --> approved
  awaiting_approval --> rejected
  awaiting_approval --> expired
  approved --> dispatched
  dispatched --> in_progress
  dispatched --> completed
  in_progress --> in_progress: status update
  in_progress --> completed
  in_progress --> failed
  dispatched --> failed
  failed --> queued: retry
  queued --> cancelled
  awaiting_approval --> cancelled
  dispatched --> cancelled
  in_progress --> cancelled
  completed --> [*]
  rejected --> [*]
  cancelled --> [*]
  expired --> [*]
```

Core path: **`queued → awaiting_approval → dispatched → in_progress → completed / failed`**. Every transition is appended to `dispatch_status_history` with actor and time. `DISPATCH_TRANSITIONS` and `canTransition()` in `shared/event-bus.ts` encode the allowed moves.

## 6. Results back to the board

A bot reports through `POST /hub/dispatches/{dispatchId}/status` or the webhook with a `BotResultReport`:

- `status`: `in_progress`, `completed`, or `failed`; `awaitingHumanReview: true` parks a prep & show result.
- `summary`: short human-readable status for the board and push body.
- `boardUpdates[]`: proposed writes (`create`, `update`, `complete`, `append_status`) to a module slot. Applied if the bot is allowed to write that slot and the tier permits; otherwise queued for approval.
- `followUpEvent`: optional chained handoff.

Applied writes are audited with `actor.kind = "bot"`, and notification rules decide who gets a `bot_updates` push (default both), respecting quiet hours.

## 7. Worked example A — sell the Peloton via Mark

| Step | Event / dispatch | Status |
|---|---|---|
| 1 | Summer tags "Sell Peloton on FB Marketplace" → `todo.tagged` [sell] | event `received` |
| 2 | `route-sell-to-mark` matches | event `routed`; dispatch to Mark `queued` (prep & show) |
| 3 | Hub dispatches to Mark | `dispatched` → `in_progress` |
| 4 | Mark returns `listing.drafted` with draft | `awaiting_approval`; approvals push |
| 5 | Either admin approves posting | `approved` → `dispatched` |
| 6 | Mark posts; reports `listing.posted` | `in_progress`; board item → "Posted"; bot_updates push to both |
| 7 | Buyer scheduled / sold: `listing.pickup_scheduled`, `listing.sold` | board item updated; push to both |
| 8 | Mark reports done | `completed`; to-do checked off |

## 8. Worked example B — healthcare appointment via Call Bot

| Step | Event / dispatch | Status |
|---|---|---|
| 1 | Healthcare bot emits `health.appointment_needed` {patient, provider: pediatrician, preferredDates} | event `received` |
| 2 | `route-health-appointment-needed` → Call Bot, `always_ask` | dispatch `awaiting_approval`; approvals push with date choices |
| 3 | Bruce or Summer approves and picks a date (`chosenOption`) | `approved` → `queued` → `dispatched` |
| 4 | Call Bot calls the pediatrician's office | `in_progress` |
| 5 | Call Bot reports `appointment.booked` {appointmentAt, confirmation} | `completed` |
| 6 | `route-appointment-booked` → board | confirmation written to To-Dos; bot_updates push to both |
| 7 | Optional follow-up `calendar.add_requested` → Cal | chained dispatch, prep & show |

If the office offers a different date, Call Bot reports `in_progress` with `awaitingHumanReview: true` and the offered options; the dispatch returns to `awaiting_approval`.

## 9. Storage and API

Tables: `bus_events`, `routing_rules`, `bot_dispatches`, `dispatch_status_history`, `dispatch_approvals`, `bot_sources`, `bot_webhook_receipts`.

Endpoints:
- `POST /bots/webhook` — bot events, results, standups (HMAC)
- `GET|POST /hub/events`, `GET /hub/events/{eventId}` — list, publish, trace by correlation
- `GET|POST /hub/routing-rules`, `PUT|DELETE /hub/routing-rules/{ruleId}`
- `GET /hub/dispatches`, `GET /hub/dispatches/{dispatchId}`
- `POST /hub/dispatches/{dispatchId}/decision`, `/cancel`, `/retry`
- `POST /hub/dispatches/{dispatchId}/status` — bot progress/result (HMAC)
