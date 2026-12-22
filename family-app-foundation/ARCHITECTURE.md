# Opsal Family App — Foundation Architecture

**Status:** Foundation and architecture only. No module is built yet.
**Date:** December 21, 2026 (PT)
**Evolves from:** Opsal Family Mission Control (`Rocksalt27/Opsal-Mission-Control`, live at https://family-mission-control.apps.grok.bot)

> This folder is a clean, standalone foundation. The existing Mission Control repo was **not** cloned, modified, or touched while preparing it.

---

## 1. Vision

Evolve Opsal Family Mission Control into an all-in-one **"master communication board"** for a predictable, proactive family lifestyle:

- **One source of truth** shared by Bruce and Summer on every device.
- **Visual, interactive, playful**: a tactile side-scrolling board, not text lists or plain charts.
- **Bot hub**: family to-dos and app events are routed automatically to the right bot, and bot results flow back to the board and to push notifications.
- **Morning Meeting Brief** ready before 6:00 AM PT, with an optional 60-second voice version.
- **Built one module at a time**, into 8 pre-mapped empty slots: `goals`, `finance`, `homeschool`, `todos`, `groceries`, `purchases`, `vacation`, `retirement`.

## 2. System diagram

```mermaid
flowchart LR
  subgraph Clients
    A1["Bruce's Pixel<br/>Native Android APK (Capacitor)"]
    A2["Summer's Pixel<br/>Native Android APK (Capacitor)"]
    W1["Summer's iPad<br/>Web app (Safari / PWA)"]
    W2["Bruce's Lenovo<br/>Web app (browser)"]
  end

  subgraph Backend["Shared backend — one source of truth"]
    API["API (TypeScript)<br/>auth · board · modules · devices · hub"]
    DB[("PostgreSQL<br/>users · slots · items · audit<br/>bus_events · dispatches · briefs")]
    HUB["Bot Hub<br/>routing rules + autonomy gate"]
    PUSH["Push dispatcher<br/>channels · quiet hours"]
    BRIEF["Morning Brief assembler"]
    SCHED["Scheduler (PT)"]
  end

  FCM["Firebase Cloud Messaging"]

  subgraph Bots["Family bots"]
    B1["Chief Bot"]
    B2["Summer's Boss Bot"]
    B3["Cal"]
    B4["Meal Bot"]
    B5["Ramit Bot"]
    B6["Homeschool Bot"]
    B7["Mark (buy/sell)"]
    B8["Scratch Pad (private)"]
    B9["Future: Vacation Planner,<br/>Maintenance, Healthcare, Call Bot"]
  end

  A1 & A2 & W1 & W2 -- "HTTPS / JSON" --> API
  API <--> DB
  API --> HUB
  HUB <--> DB
  HUB -- "dispatch" --> Bots
  Bots -- "signed webhook: events, results, standups" --> API
  HUB --> PUSH
  BRIEF --> PUSH
  SCHED --> BRIEF
  SCHED --> HUB
  PUSH --> FCM
  FCM -- "native push" --> A1 & A2
  PUSH -. "optional web push later" .-> W1 & W2
```

## 3. Stack decision and rationale

| Layer | Choice | Why |
|---|---|---|
| Shared UI | **React + TypeScript + Vite** | Mission Control is already a phone-first React + Vite side-scrolling board (`src/App.tsx`, `Decks.tsx`, `art.tsx`, `storage.ts`). Reusing it means the playful visuals carry over instead of being rebuilt. |
| Android app | **Capacitor** wrapping the same React build | One UI codebase for Android, iPad, and Lenovo. Capacitor's official `@capacitor/push-notifications` plugin talks to FCM natively, and `@capacitor/local-notifications` / channel APIs give full control of Android channels. Produces a normal signed APK/AAB through Gradle, so sideloading is a file transfer + tap. |
| Web app | Same React build, deployed as static site / PWA | iPad and Lenovo get the identical board. |
| Shared contracts | **TypeScript** in `shared/` | Types for modules, roles, notifications, bots, and the bus are imported by backend, web, and Android. |
| Backend | **TypeScript API (Fastify or Hono)** | Same language as the clients; small, fast, easy to host. |
| Database | **PostgreSQL** | Relational integrity for audit, dispatch lifecycle, and routing; JSONB for flexible module payloads. |
| Push | **FCM HTTP v1** | The only reliable native push path on Android; works for sideloaded APKs. |
| Auth | **Passkeys** (primary), Google sign-in or magic link (fallback) | Pixels have great passkey support; no passwords to manage. |

**Why not React Native / Expo?** It would deliver a native feel, but the UI would be rewritten in React Native primitives, and the existing Mission Control visuals, CSS animations, and SVG art would not carry over. Sharing with the web would need React Native Web and extra care for iPad Safari. That is more friction for no gain here.

**Why not Kotlin?** Best pure-native Android, but it duplicates the entire UI and types, and the web app would still need React. Two UI codebases for a two-person family app is the highest-maintenance option.

**Capacitor trade-off, stated plainly:** the UI renders in Android's WebView. For a board of cards, swipe decks, and animations this is smooth on Pixel hardware, and any truly native need (push, haptics, share sheet, widgets later) is reachable through Capacitor plugins.

## 4. Evolution path from Mission Control

Mission Control today is a phone-first, horizontal side-scrolling board with six color-coded decks. Taps, checkmarks, added to-dos, overtime shifts, and decision votes persist in **`localStorage` on each device**, so Bruce's and Summer's devices do not share state. That is the core gap the new app closes.

| Mission Control deck | Theme | Target module slot |
|---|---|---|
| Doable Wins | coral | `todos` |
| Money Ladder | emerald | `finance` (+ `retirement` later) |
| Cook Mode | amber | `groceries` (meals + grocery list) |
| Homeschool / Studio | sky | `homeschool` |
| Countdowns / Horizon | sunset | `goals` (+ `vacation` countdowns) |
| Bot Squad | violet | Bot Hub status panel + Morning Brief (shell feature, not a slot) |

Steps:
1. **Keep Mission Control live** while the foundation is built. Nothing changes for the family yet.
2. **Port the shell**: copy the deck stage (scroll-snap swipe, chevrons, progress dots, SVG art) into the new app's board shell, reading from the API instead of `localStorage`.
3. **Add backend, auth, push, and Bot Hub** (this foundation's contracts).
4. **Migrate data** from `localStorage` exports and the shared Google Sheet / Calendar into the database, one slot at a time.
5. **Cut over** once the first filled slot works on all four devices; keep Mission Control as read-only fallback for a short period.

## 5. Shared data model

Core entities (see `backend/schema.sql`):

- **users**: `bruce`, `summer`; role `admin`, `full_admin = true` enforced by a CHECK constraint.
- **sessions**: per device sign-in, revocable.
- **devices**: owner, platform, FCM push token, enabled channels.
- **quiet_hours_policies**: per person.
- **module_slots**: the 8 slots with status (`empty` … `live`), board order, visual, permissions, config.
- **module_items**: generic per-slot items so early slots and bot write-backs have a home before a module defines its own tables.
- **board_layout**: single shared layout row (slot order, hidden slots, theme).
- **audit_log**: append-only (trigger blocks UPDATE/DELETE), records actor, action, before/after, and surface.
- **bot_sources**, **bot_webhook_receipts**: registered bots and replay protection.
- **bus_events**, **routing_rules**, **bot_dispatches**, **dispatch_status_history**, **dispatch_approvals**: the Bot Hub (§9).
- **notification_rules**, **notification_deliveries**.
- **morning_brief_standups**, **morning_briefs**.

Every mutable row carries `version` for optimistic concurrency, so if Bruce and Summer edit at the same moment the second save gets a `409` and the app merges or asks, instead of silently overwriting.

## 6. Auth, roles, and admin authority

- Bruce and Summer each sign in with **their own identity**; the app always knows who made a change.
- **Both are full admins with identical capabilities**: view and update all content, edit board layout, configure modules, manage notification rules and routing rules, approve bot dispatches, manage bots, view the audit log. **Summer can make any of these changes without waiting on Bruce**, matching the Mission Control admin rule set on Dec 20, 2026.
- **Audit trail**: every change records the actor (person, bot, or system), action, before/after, and where it came from (Android, web, bot webhook, Bot Hub, scheduler).
- **Bots are not admins.** A bot can only write to the slots listed in its `writable_slots`, only emit its `allowed_event_types`, and its writes are attributed to the bot (optionally "on behalf of" a person).
- Contract: `shared/auth-roles.ts`.

## 7. Android sideloaded APK and push notifications (day one)

Step-by-step build, signing, sideload, and FCM setup: `android/PUSH_AND_APK_SETUP.md`. Contract: `shared/notifications.ts`.

```mermaid
sequenceDiagram
  participant App as Android app (Capacitor)
  participant OS as Android / Play services
  participant API as Shared backend
  participant FCM as Firebase Cloud Messaging

  App->>OS: Request POST_NOTIFICATIONS (Android 13+)
  App->>OS: Create channels (urgent, approvals, morning_brief, bot_updates, gentle_nudge)
  App->>FCM: Register for push
  FCM-->>App: FCM registration token
  App->>API: POST /devices {owner, pushToken, enabledChannels}
  Note over API: Later: event, bot result, or brief ready
  API->>API: Apply notification rules + quiet hours
  API->>FCM: HTTP v1 message (data payload, channel, deep link)
  FCM-->>OS: Deliver to device
  OS-->>App: Show on channel, tap opens opsalfamily deep link
```

**Channels**

| Channel | Use | Importance | Quiet hours |
|---|---|---|---|
| `urgent` | Time-critical family alerts | High, heads-up | Bypasses |
| `approvals` | Bot needs a yes/no (prep & show, always ask) | High, heads-up | Held |
| `morning_brief` | Daily unified brief | Default | Held |
| `bot_updates` | Bot status flowing back (listing posted, appointment booked) | Default | Held |
| `gentle_nudge` | Low-pressure reminders, 1–2 doable wins | Low, silent | Held |

**Deep links** use the `opsalfamily://` scheme, with optional verified HTTPS App Links later:
`opsalfamily://board`, `opsalfamily://module/{slot}`, `opsalfamily://module/{slot}/item/{id}`, `opsalfamily://brief/{date}`, `opsalfamily://approval/{dispatchId}`, `opsalfamily://dispatch/{dispatchId}`.

**Quiet hours**: per person, default 21:30–06:00 PT, behavior `hold_until_end` (deliver when quiet hours end), `deliver_silently`, or `drop_if_stale`. Only `urgent` passes through by default. An optional `shiftAware` flag lets Bruce's 24-hour shift days (7 AM–7 AM every 4th day) layer on later.

**Delivery details**: data-only FCM messages so the app controls channel rendering; `collapseKey` so repeated status updates replace rather than stack; `expiresAt` for stale pushes; tokens marked invalid when FCM reports `UNREGISTERED`.

## 8. Module registry: 8 empty slots

Contract: `shared/module-registry.ts`. Manifests: `modules/<slot>.json`. Every slot ships with `status: "empty"` and a placeholder stub.

| Slot | Title | Board order | Suggested fill phase | Migrates from |
|---|---|---|---|---|
| `goals` | Goals & Horizon | 1 | 5 | Countdowns / Horizon |
| `finance` | Finance & Money Ladder | 2 | 4 | Money Ladder |
| `homeschool` | Homeschool Studio | 3 | 6 | Homeschool / Studio |
| `todos` | Family To-Dos & Doable Wins | 4 | 1 | Doable Wins |
| `groceries` | Groceries & Meals | 5 | 2 | Cook Mode |
| `purchases` | Purchases & Sales | 6 | 3 | Horizon purchase goals |
| `vacation` | Vacation & Trips | 7 | 7 | Horizon |
| `retirement` | Retirement & Freedom | 8 | 8 | Money Ladder |

Each manifest declares: id, title, status, board order, visual (icon, theme, rail label, empty-state copy), permissions (both humans view/update/configure; listed bot writers), notification defaults, deep link, migration sources, and the event types it emits to and accepts from the Bot Hub.

**Plugin interface** (`ModulePlugin`): a filled module exports its `manifest`, `getCardSummary()` for the board card, optional `loadState()`, `validateUpdate()`, and lazy UI entry points (`Card`, `DetailView`, `SettingsPanel`). The shell only talks to modules through this interface, so slots can be built, paused, or swapped independently.

## 9. Bot Hub: message bus and routing layer

Full specification: `BOT_HUB_ROUTING.md`. Contract: `shared/event-bus.ts`.

The family app is the **hub**. Family to-dos and app events go **in**; routing rules pick the right bot; the autonomy gate decides whether a human must approve; the hub dispatches **out** to the bot; and bot results and status updates flow **back** to the shared board and to push notifications for Bruce and Summer.

```mermaid
sequenceDiagram
  autonumber
  participant U as Bruce or Summer (app)
  participant API as Backend API
  participant BUS as Bot Hub (bus_events)
  participant R as Routing rules
  participant G as Autonomy gate
  participant BOT as Target bot
  participant BRD as Shared board
  participant P as Push dispatcher

  U->>API: Create/tag to-do or trigger action
  API->>BUS: Event envelope (id, type, source, moduleSlot, payload, actor, autonomyTier, correlationId, status)
  BUS->>R: Match event type / tags / slot / source bot
  R-->>BUS: Target bot + autonomy tier (+ approval policy)
  BUS->>G: Evaluate tier
  alt auto
    G->>BOT: Dispatch (queued -> dispatched)
  else prep & show
    G->>BOT: Dispatch to prepare
    BOT-->>BUS: Prepared result (awaitingHumanReview)
    BUS->>P: approvals push to Bruce/Summer
    U->>G: Approve / reject / request changes
    G->>BOT: Proceed with approved action
  else always ask
    G->>P: approvals push (awaiting_approval)
    U->>G: Approve (optionally choose an option, e.g., date)
    G->>BOT: Dispatch
  end
  BOT-->>BUS: Status updates (in_progress) and result (completed / failed)
  BUS->>BRD: Write back status/result to module slot (audited as bot)
  BUS->>P: bot_updates push to both
  P-->>U: Notification with deep link to the item
```

### Example 1: selling an item on Facebook Marketplace → Mark

```mermaid
sequenceDiagram
  participant S as Summer (or Bruce)
  participant BUS as Bot Hub
  participant M as Mark
  participant BRD as Purchases slot
  participant P as Push

  S->>BRD: To-do "Sell Peloton on FB Marketplace" (tag: sell)
  BRD->>BUS: todo.tagged {itemName, askingPrice, marketplace}
  BUS->>M: route-sell-to-mark (prep_and_show): draft listing
  M-->>BUS: listing.drafted + prepared listing
  BUS->>P: approvals push: "Mark drafted the Peloton listing"
  S->>BUS: Approve posting (either admin)
  BUS->>M: Post approved listing
  M-->>BUS: listing.posted / listing.pickup_scheduled / listing.sold
  BUS->>BRD: Update item status (route-mark-listing-status -> board)
  BUS->>P: bot_updates push to both
```

Note: memory records that the family moved the Marketplace target post time for the Peloton ($275) and Thule Chariot ($200) to Christmas Day evening, Dec 25, 2026, 5–8 PM PT. The hub does not post anything on its own; posting is an external action and stays behind the approval gate.

### Example 2: Healthcare flags an appointment → Call Bot (human-in-the-loop)

```mermaid
sequenceDiagram
  participant H as Healthcare bot
  participant BUS as Bot Hub
  participant C as Call Bot
  participant A as Bruce or Summer
  participant BRD as To-Dos slot
  participant CAL as Calendar (via Cal, later)

  H->>BUS: health.appointment_needed {patient, provider, reason, preferredDates}
  BUS->>BUS: route-health-appointment-needed -> Call Bot, always_ask
  BUS->>A: approvals push (awaiting_approval) with preferred dates
  A->>BUS: Approve + choose date
  BUS->>C: Dispatch: call pediatrician's office, book chosen date
  C-->>BUS: call progress (in_progress)
  C-->>BUS: appointment.booked {appointmentAt, confirmation}
  BUS->>BRD: Write booking confirmation, mark to-do done
  BUS->>CAL: Optional follow-up event to add calendar entry (prep & show)
  BUS->>A: bot_updates push to both
```

### Key pieces

- **Event envelope**: `id`, `type`, `source`, `moduleSlot`, `payload`, `actor`, `autonomyTier`, `correlationId`, `status`, plus `causationId`, `direction`, `tags`, `idempotencyKey`, timestamps.
- **Routing rules registry**: match on event types (exact or `prefix.*`), tags, module slots, source bots, and payload values; target a bot, the board, or the brief collector; set autonomy tier and approval policy; `maxChainDepth` guards bot-to-bot chains.
- **3-tier autonomy**: `auto` (do it), `prep_and_show`, `always_ask`. Either admin can approve unless a rule's policy restricts it.
- **Dispatch lifecycle**: `queued → awaiting_approval → approved → dispatched → in_progress → completed / failed`, with `rejected`, `cancelled`, `expired`, and retry from `failed`.
- **Traceability**: one `correlationId` links the original event, every dispatch, chained handoffs, board writes, and notifications.

## 10. Bot plugin and Morning Meeting Brief

Contract: `shared/bot-bridge.ts`.

**Plugging in a bot**
1. An admin registers the bot (`POST /bots`); it gets its own secret (stored by reference, never in code).
2. The bot sends signed webhooks to `POST /bots/webhook` with `X-Opsal-Bot-Id`, `X-Opsal-Timestamp`, `X-Opsal-Signature` (HMAC-SHA256), and `X-Opsal-Idempotency-Key`.
3. The hub checks the signature, timestamp (≤ 5 minutes old), replay key, and the bot's allowed event types and writable slots.
4. Bots that cannot push can use `polling_pull` (check `GET /hub/dispatches?botId=…`) or `manual_relay` through Chief Bot.

Registered sources: Chief Bot, Summer's Boss Bot, Cal, Meal Bot, Ramit Bot, Homeschool Bot, Mark, Scratch Pad (private), plus planned Vacation Planner, Maintenance, Healthcare, and Call Bot.

**Scratch Pad boundary**: Scratch Pad is private. Its ideas never reach the board or become tasks unless Bruce explicitly says **"promote this"**; only then is `idea.promoted` emitted, routed to Bruce for review with Chief Bot.

**Morning Meeting Brief pipeline**

```mermaid
flowchart LR
  S1["~5:00 AM PT<br/>Specialist standups:<br/>Cal, Meal Bot, Ramit Bot,<br/>Homeschool Bot, Mark,<br/>Summer's Boss Bot, Chief Bot"]
  S2["5:30 AM PT<br/>Standup deadline"]
  S3["5:45 AM PT<br/>Assembler merges sections,<br/>dedupes, marks missing bots"]
  S4["By 6:00 AM PT<br/>Publish brief + morning_brief push"]
  S5["Board: brief card<br/>+ optional 60-second voice brief"]
  S1 --> S2 --> S3 --> S4 --> S5
```

- Standups arrive as `brief.standup_submitted` and route to the brief collector.
- Sections: today's top wins, decisions waiting, approvals pending, horizon deadlines, meals today, groceries, homeschool, money, bot status, calendar.
- Phone-first: a 2–5 line short text plus the full visual brief card. Mark's standup stays 2 lines.
- A missing specialist is listed as `missingFrom`; the brief still publishes on time.
- Summer's standup view stays light: top 1–2 due-today items plus any quick decision waiting on her.

## 11. Visual, interactive, playful UI shell

Both Bruce and Summer are visual learners. Bruce called an earlier Mission Control presentation boring, rejected a pie-chart restyle as "the same thing", and asked for a side-scrolling board with more graphics; he later called the interactive side-scrolling version much better.

**Principles**
1. **Board first**: a horizontal, swipeable stage of large illustrated cards (scroll-snap), with a rail/mini-map to jump between slots.
2. **Show, don't list**: icons, illustrations, progress rings, countdowns, and status badges over paragraphs and plain charts.
3. **Tactile**: big tap targets (min 48 px), drag to reorder, swipe to complete, satisfying check animations and haptics on Android.
4. **Playful, calm**: warm colors per slot, friendly empty states, small celebrations for finished wins; never noisy.
5. **Phone-first, scales up**: one-card-per-screen on Pixel, two to three cards on iPad, full stage with chevrons on Lenovo.
6. **Glanceable status**: bot activity and pending approvals appear as badges on the relevant slot card and in an approvals tray.
7. **Accessible**: respects reduced-motion, sufficient contrast, labels for screen readers.

**Shell layout**

```text
┌──────────────────────────────────────────────────────────────┐
│ ☀ Morning Brief   [Approvals ②]   Bruce ●  Summer ●   ⚙      │  top bar
├──────────┬───────────────┬───────────────┬───────────────────┤
│  🎯      │   ✅          │   🥕          │   🏷️             │
│  Goals   │   Wins        │   Meals       │   Buy/Sell        │  swipe →
│  (empty) │   (empty)     │   (empty)     │   (empty)         │
│  ◯       │   ◯           │   ◯           │   ◯              │
├──────────┴───────────────┴───────────────┴───────────────────┤
│ 🎯 🪜 🎨 ✅ 🥕 🏷️ 🚐 🌅      ● ○ ○ ○ ○ ○ ○ ○                 │  rail + dots
└──────────────────────────────────────────────────────────────┘
```

**Component contract (shell ↔ slot card)**

| Component | Responsibility | Inputs |
|---|---|---|
| `BoardShell` | Horizontal stage, snap scrolling, rail, dots, chevrons | `BoardState` |
| `TopBar` | Morning brief entry, approvals tray count, presence, settings | brief date, pending approvals |
| `ModuleSlotCard` | Illustrated card for one slot; empty-state art when `status = "empty"` | `ModuleSlotManifest`, `ModuleCardSummary` |
| `EmptySlotArt` | Playful "slot reserved" illustration and copy | manifest visual |
| `SummaryChips` | Small visual chips (counts, due dates, progress) | `ModuleSummaryChip[]` |
| `BotActivityBadge` | Shows active dispatches / last bot update on a slot | dispatches for slot |
| `ApprovalsTray` | Lists dispatches `awaiting_approval` with approve / reject / choose option | `BotDispatch[]` |
| `MorningBriefCard` | Visual daily brief with play button for voice | `MorningBrief` |
| `ModuleDetailView` | Full-screen view supplied by the module plugin | plugin `ui.DetailView` |
| `AuditTrailSheet` | "Who changed what, when" for an item or slot | `AuditEntry[]` |

## 12. Phased rollout (one module at a time)

| Phase | Scope | Done when |
|---|---|---|
| 0 | **Foundation (this folder)**: contracts, schema, API skeleton, docs | Reviewed and approved by Bruce and Summer |
| 1 | Platform: backend + DB + auth (both admins) + board shell + Android APK + FCM push | Both Pixels receive a test push that deep-links to a slot |
| 2 | Bot Hub core: events, routing rules, autonomy gate, approvals tray, bot webhook | A test event routes to a bot and its result returns to the board |
| 3 | Morning Brief pipeline | Brief published before 6:00 AM PT |
| 4 | Fill `todos` | Shared Family To-Do List works on all 4 devices |
| 5 | Fill `groceries` | Grocery list + 14-day meal plan |
| 6 | Fill `purchases` | Mark routing for sell/buy flows |
| 7 | Fill `finance` | Money ladder, budget lines, sinking fund |
| 8 | Fill `goals` | Countdowns and deadlines |
| 9 | Fill `homeschool` | Links to Summer's Homeschool Drive folder |
| 10 | Fill `vacation` | Trips and packing |
| 11 | Fill `retirement` | Long-range plan and milestones |

The fill order is a suggestion: start where the family gets daily value (to-dos, groceries/meals), then purchases, which exercises the Bot Hub with Mark. Either admin can reorder.

## 13. Security boundaries

- Bot secrets and the FCM service account live only in the host's secret store; the repo holds references.
- The Android app never contains server credentials; it only holds the user's session token in secure storage.
- External actions (posting a listing, placing a call, sending a message, purchases) stay behind the autonomy gate and human approval unless a rule explicitly allows `auto`.
- The audit log is append-only.
