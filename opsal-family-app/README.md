# Opsal Family App

Publish folder for the Phase 1 family board. The repository root stays the existing Mission Control app folder so `family-mission-control` is not republished from this copy.

Local preview of the same Phase 1 app runs from the repository root:

```bash
npm install
npm run dev
```

Published hosting uses Postgres via `DATABASE_URL`. Local preview falls back to SQLite.

Grocery List, Meal Planning, Homeschool Studio, Buy & Sell, and Trips & Experiences are separate live slots:

- Grocery List: `GET/POST /api/groceries`, item edits, store delivery/pickup toggles
- Meal Planning: `GET/POST /api/meals`, recipes, and MacroFactor targets
- Homeschool Studio: `GET/POST /api/homeschool`, printable PDFs, rewards, and printer settings
- Buy & Sell: `GET/POST /api/buysell`, searches, finds, listings, radar, trust badges, and price/pickup approvals
- Trips & Experiences: `GET /api/trips`, ambitions/budget, availability, suggestions, and booking

Boss Bot, Chief Bot, Meal Bot, Homeschool Bot, MarkBot, and the Trip Planner bot can write through the same endpoints with signed `x-opsal-*` headers.
