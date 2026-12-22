# Opsal Family App (Phase 1)

Evolves Opsal Family Mission Control into a shared family board for Bruce and Summer. Live `main` stays the current Mission Control until this work is reviewed.

Phase 1 adds:

- Shared TypeScript API with PostgreSQL (`DATABASE_URL`) or automatic SQLite fallback
- Separate Bruce and Summer identities with equal full-admin rights and an append-only audit log
- Device push registration and FCM HTTP v1 dispatch (stubbed when FCM credentials are unset)
- Bot Hub message bus, routing rules, 3-tier autonomy gate, and approval queue
- Morning Meeting Brief endpoints
- Side-scrolling shell with 8 module slots; **To-Dos** is live
- Capacitor config for the sideloaded Android APK

Foundation contracts live in `family-app-foundation/`. Working copies used by the app are in `shared/`, `modules/`, `backend/`, and `android/`.

## Run locally

```bash
npm install
npm run dev
```

Open http://127.0.0.1:4173/

- Family password: `MISSION_CONTROL_PASSWORD` (local preview defaults to `family` when that env var is unset)
- Then choose **Bruce** or **Summer**

Optional:

- `DATABASE_URL` — use PostgreSQL instead of `data/opsal-family.sqlite`
- `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY` — real FCM HTTP v1 sending

## Test the flagship Bot Hub flows

1. Unlock, sign in as Summer.
2. Open **Wins**, add a to-do tagged `sell` (for example “Sell lamp”).
3. Bot Hub routes it to Mark, Mark drafts a listing, and an approval card appears.
4. Approve as either admin; status flows back onto the to-do.
5. Tap **Healthcare flagged an appointment**. An always-ask approval appears for Call Bot with a date picker.

## Checks

```bash
npm run typecheck
npm test
npm run build
```

## Android

See `android/PUSH_AND_APK_SETUP.md`. Same web build, wrapped with Capacitor:

```bash
npm run cap:sync
```
