import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as esbuild from 'esbuild'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const postgres = await readFile(path.join(root, 'backend', 'schema.sql'), 'utf8')
const sqlite = await readFile(path.join(root, 'backend', 'schema.sqlite.sql'), 'utf8')
await writeFile(
  path.join(root, 'backend', 'src', 'schema-text.ts'),
  `// Generated from backend/schema.sql and backend/schema.sqlite.sql. Do not edit by hand.\nexport const POSTGRES_SCHEMA = ${JSON.stringify(postgres)}\nexport const SQLITE_SCHEMA = ${JSON.stringify(sqlite)}\n`,
)

await mkdir(path.join(root, 'server'), { recursive: true })
await esbuild.build({
  absWorkingDir: root,
  entryPoints: ['server/hosted-api.ts'],
  outfile: 'server/hosted-api.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  packages: 'external',
  banner: {
    js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);',
  },
})

const routes = [
  'api/session.js',
  'api/health.js',
  'api/unlock.js',
  'api/lock.js',
  'api/identity.js',
  'api/me.js',
  'api/board.js',
  'api/board/layout.js',
  'api/modules.js',
  'api/modules/[slot].js',
  'api/modules/[slot]/items.js',
  'api/modules/[slot]/items/[id].js',
  'api/hub/events.js',
  'api/hub/events/[id].js',
  'api/hub/routing-rules.js',
  'api/hub/dispatches.js',
  'api/hub/dispatches/[id].js',
  'api/hub/dispatches/[id]/decision.js',
  'api/hub/dispatches/[id]/cancel.js',
  'api/hub/dispatches/[id]/retry.js',
  'api/hub/demo/appointment.js',
  'api/brief/latest.js',
  'api/brief/standups.js',
  'api/briefs/latest.js',
  'api/briefs/standups.js',
  'api/briefs/[date].js',
  'api/briefs/[date]/publish.js',
  'api/notifications/preferences/quiet-hours.js',
  'api/notifications/rules.js',
  'api/notifications/test.js',
  'api/bots.js',
  'api/bots/webhook.js',
  'api/finance.js',
  'api/groceries.js',
  'api/groceries/items.js',
  'api/groceries/items/[id].js',
  'api/groceries/stores.js',
  'api/groceries/stores/[id].js',
  'api/groceries/clear-checked.js',
  'api/meals.js',
  'api/meals/targets.js',
  'api/meals/recipes.js',
  'api/meals/recipes/[id].js',
  'api/meals/[id].js',
  'api/homeschool.js',
  'api/homeschool/sheets.js',
  'api/homeschool/sheets/[id].js',
  'api/homeschool/pdf.js',
  'api/homeschool/print.js',
  'api/homeschool/rewards.js',
  'api/homeschool/rewards/complete.js',
  'api/homeschool/settings.js',
  'api/homeschool/printer.js',
  'api/homeschool/drive.js',
  'api/buysell.js',
  'api/buysell/searches.js',
  'api/buysell/searches/[id].js',
  'api/buysell/finds.js',
  'api/buysell/finds/[id].js',
  'api/buysell/finds/[id]/pursue.js',
  'api/buysell/listings.js',
  'api/buysell/listings/[id].js',
  'api/buysell/listings/[id]/submit.js',
  'api/buysell/listings/[id]/share-address.js',
  'api/buysell/finds/[id]/share-address.js',
  'api/buysell/radar.js',
  'api/buysell/radar/[id].js',
  'api/buysell/radar/[id]/list.js',
  'api/purchases.js',
  'api/trips.js',
  'api/trips/ambitions.js',
  'api/trips/budget.js',
  'api/trips/availability.js',
  'api/trips/suggestions.js',
  'api/trips/suggestions/[id]/book.js',
  'api/trips/items/[id]/calendar.js',
  'api/vacation.js',
  'api/freedom.js',
  'api/freedom/drawdown.js',
  'api/retirement.js',
  'api/retirement/drawdown.js',
  'api/todos.js',
  'api/todos/[id].js',
  'api/todos/[id]/complete.js',
  'api/todos/[id]/snooze.js',
  'api/maintenance.js',
  'api/maintenance/items.js',
  'api/maintenance/items/[id].js',
  'api/maintenance/items/[id]/complete.js',
  'api/maintenance/items/[id]/calendar.js',
  'api/maintenance/templates/[id]/activate.js',
  'api/maintenance/calendar.js',
  'api/maintenance/calendar.ics.js',
  'api/healthcare.js',
  'api/healthcare/drive.js',
  'api/healthcare/folder.js',
  'api/healthcare/profiles/[id].js',
  'api/healthcare/visits.js',
  'api/healthcare/visits/[id]/log.js',
  'api/healthcare/vaccines.js',
  'api/healthcare/vaccines/[id].js',
  'api/healthcare/insurance.js',
  'api/healthcare/insurance/[id].js',
  'api/healthcare/checklist/[id].js',
  'api/devices.js',
  'api/audit.js',
  'api/bus/events.js',
  'api/approvals.js',
  'api/v1/[...path].js',
  'api/[...path].js',
]

for (const route of routes) {
  const file = path.join(root, route)
  await mkdir(path.dirname(file), { recursive: true })
  const depth = route.split('/').length - 1
  const prefix = '../'.repeat(depth)
  await writeFile(
    file,
    `export const config = { api: { bodyParser: false } }\nexport { default } from '${prefix}server/hosted-api.js'\n`,
  )
}

console.log(`bundle-api: wrote ${routes.length} hosted routes`)
