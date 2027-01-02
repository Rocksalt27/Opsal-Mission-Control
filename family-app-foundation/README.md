# Opsal Family App — Foundation

Foundation and architecture for evolving **Opsal Family Mission Control** into an all-in-one **"master communication board"** for Bruce and Summer. This folder contains **contracts, schemas, stubs, and docs only**. No module is built, and the existing `Rocksalt27/Opsal-Mission-Control` repo was not touched.

## Start here

1. [`ARCHITECTURE.md`](ARCHITECTURE.md) — vision, system diagram, stack decision, migration path, data/auth model, push, module slots, Bot Hub, Morning Brief, UI shell, rollout.
2. [`BOT_HUB_ROUTING.md`](BOT_HUB_ROUTING.md) — event envelope, routing rules, autonomy gate, dispatch lifecycle, worked examples (Mark listing; Healthcare → Call Bot).
3. [`android/PUSH_AND_APK_SETUP.md`](android/PUSH_AND_APK_SETUP.md) — build, sign, and sideload the APK on both Pixels; FCM day-one push.

## Layout

```text
family-app-foundation/
├── README.md
├── ARCHITECTURE.md
├── BOT_HUB_ROUTING.md
├── shared/                  # TypeScript contracts shared by backend, web, Android
│   ├── module-registry.ts   # 8 empty module slots + ModulePlugin interface
│   ├── auth-roles.ts        # Bruce & Summer identities, equal full-admin, audit actor
│   ├── notifications.ts     # Android channels, payloads, deep links, quiet hours
│   ├── bot-bridge.ts        # Bot sources, webhook auth, Morning Brief contracts
│   └── event-bus.ts         # Bot Hub envelope, routing rules, dispatch lifecycle
├── backend/
│   ├── api-contract.yaml    # OpenAPI 3.1 skeleton
│   └── schema.sql           # PostgreSQL foundational schema + seed slots/bots/rules
├── android/
│   └── PUSH_AND_APK_SETUP.md
└── modules/                 # 8 empty slot manifest stubs
    ├── goals.json
    ├── finance.json
    ├── homeschool.json
    ├── todos.json
    ├── groceries.json
    ├── purchases.json
    ├── vacation.json
    └── retirement.json
```

## Key decisions (short)

- **Stack:** React + TypeScript + Vite UI (same family as Mission Control), wrapped by **Capacitor** for the sideloaded Android APK, same build served as the web app for iPad and Lenovo. TypeScript API + PostgreSQL backend as the single source of truth.
- **Push:** FCM HTTP v1 from day one, five Android channels, `opsalfamily://` deep links, per-person quiet hours.
- **Access:** Bruce and Summer have separate identities and equal full-admin rights; every change is attributed in an append-only audit log.
- **Bot Hub:** events route to bots by rules, pass a 3-tier autonomy gate (auto / prep & show / always ask), and results flow back to the board and pushes.

## When ready to build (Phase 1)

1. Review and approve this foundation with Bruce and Summer.
2. Create the app repo (or a new branch of Mission Control, only when Bruce decides) and copy `shared/` in.
3. Stand up PostgreSQL and apply `backend/schema.sql`.
4. Implement the API against `backend/api-contract.yaml`.
5. Port the Mission Control side-scrolling shell to read from the API.
6. Wrap with Capacitor and follow `android/PUSH_AND_APK_SETUP.md`.
7. Fill module slots one at a time, starting with `todos` (suggested order in ARCHITECTURE §12).

## Validate the foundation

```bash
# Type-check contracts
npx -p typescript tsc --noEmit --strict --target es2022 --module nodenext --moduleResolution nodenext shared/*.ts

# Load schema into a scratch PostgreSQL database
psql -d <scratch_db> -v ON_ERROR_STOP=1 -f backend/schema.sql

# Check manifests are valid JSON
for f in modules/*.json; do node -e "JSON.parse(require('fs').readFileSync('$f'))" && echo "$f ok"; done
```
