# Opsal Family App

Publish folder for the Phase 1 family board. The repository root stays the existing Mission Control app folder so `family-mission-control` is not republished from this copy.

Local preview of the same Phase 1 app runs from the repository root:

```bash
npm install
npm run dev
```

Published hosting uses Postgres via `DATABASE_URL`. Local preview falls back to SQLite.

Family To-Do List, Grocery List, Meal Planning, Homeschool Studio, Buy & Sell, Trips & Experiences, Freedom, and Family Healthcare Hub are separate live slots:

- Grocery List: `GET/POST /api/groceries`, item edits, store delivery/pickup toggles
- Meal Planning: `GET/POST /api/meals`, recipes, and MacroFactor targets
- Homeschool Studio: `GET/POST /api/homeschool`, printable PDFs, rewards, and printer settings
- Buy & Sell: `GET/POST /api/buysell`, searches, finds, listings, radar, trust badges, and price/pickup approvals
- Trips & Experiences: `GET /api/trips`, ambitions/budget, availability, suggestions, and booking
- Freedom: `GET/PUT /api/freedom` and `/api/retirement`, Coast FI / Full FI status, yearly progress, and experience drawdown. Example values stay labeled until Ramit Bot syncs.
- Family To-Do List + Maintenance: `GET/POST /api/todos`, complete/snooze, `/api/maintenance` registry, starter templates, calendar sync, and `.ics` export.
- Family Healthcare Hub: `GET /api/healthcare`, profiles, preventative visits, custom vaccine plans, Drive links, and Regence-vs-Kaiser comparison rows. Starter entries stay labeled until real records are added.

Boss Bot, Chief Bot, Meal Bot, Homeschool Bot, MarkBot, the Trip Planner bot, Ramit Bot, the Maintenance bot, and the Healthcare Bot can write through the same endpoints with signed `x-opsal-*` headers.
