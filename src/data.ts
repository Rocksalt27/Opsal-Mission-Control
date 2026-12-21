import type { BucketId, DeckId } from './types'

export const SNAPSHOT_DATE = '2026-12-20'

export const DECKS: {
  id: DeckId
  label: string
  short: string
  theme: string
}[] = [
  { id: 'wins', label: 'Doable Wins', short: 'Wins', theme: 'coral' },
  { id: 'money', label: 'Money Ladder', short: 'Money', theme: 'emerald' },
  { id: 'meals', label: 'Cook Mode', short: 'Meals', theme: 'amber' },
  { id: 'school', label: 'Homeschool', short: 'Studio', theme: 'sky' },
  { id: 'horizon', label: 'Countdowns', short: 'Horizon', theme: 'sunset' },
  { id: 'bots', label: 'Bot Squad', short: 'Bots', theme: 'violet' },
]

export const WINS = [
  {
    id: 'win-powells',
    title: "Pick up Powell's Books order",
    hint: 'One trip, one win.',
  },
  {
    id: 'win-models',
    title: 'Jot down Peloton & Chariot model details',
    hint: "Unblocks Mark's FB Marketplace listings.",
  },
] as const

export const WEEK_TODOS = [
  {
    id: 'week-wrap',
    when: 'Mon Dec 21',
    title: 'Wrap Christmas presents & frozen cinnamon roll prep with Katie',
  },
  { id: 'week-bread', when: 'Tue Dec 22', title: 'Start crusty bread' },
  { id: 'week-fries', when: 'Wed Dec 23', title: 'Prep fries potatoes' },
  { id: 'week-library', when: 'This week', title: 'Return Sandy library books' },
] as const

export const BUCKETS: { id: BucketId; label: string }[] = [
  { id: 'dated', label: 'Dated / Short-Term' },
  { id: 'shared', label: 'Shared Family & Home' },
  { id: 'purchase', label: 'Purchase Goals' },
  { id: 'longterm', label: 'Longer-Term & Tech' },
]

export const HORIZON_TODOS: { id: string; bucket: BucketId; title: string }[] = [
  { id: 'dated-wrap', bucket: 'dated', title: 'Mon Dec 21 · Wrap Christmas presents & cinnamon rolls with Katie' },
  { id: 'dated-bread', bucket: 'dated', title: 'Tue Dec 22 · Start crusty bread' },
  { id: 'dated-fries', bucket: 'dated', title: 'Wed Dec 23 · Prep fries potatoes' },
  { id: 'dated-library', bucket: 'dated', title: 'Return Sandy library books' },
  { id: 'dated-quilt', bucket: 'dated', title: 'Tue Dec 29 · Finish quilt' },
  { id: 'shared-luke', bucket: 'shared', title: 'Pick Bruce time-off block to potty train Luke' },
  { id: 'shared-bend', bucket: 'shared', title: 'Validate Feb Bend trip' },
  { id: 'shared-dental', bucket: 'shared', title: 'Overdue dental / medical & PCPs' },
  { id: 'shared-garage', bucket: 'shared', title: 'Garage cleanup giveaway · 100 items' },
  { id: 'shared-soap', bucket: 'shared', title: 'Make laundry soap by mid-Jan' },
  { id: 'shared-sinking', bucket: 'shared', title: '1% home maintenance sinking fund' },
  { id: 'shared-annon', bucket: 'shared', title: 'Compounded $ for Annon' },
  { id: 'shared-ato', bucket: 'shared', title: 'Ato shoes / socks / lifejacket' },
  { id: 'shared-allie', bucket: 'shared', title: 'Text Allie re bike drop-off' },
  { id: 'buy-rug', bucket: 'purchase', title: 'New rug' },
  { id: 'buy-muffin', bucket: 'purchase', title: 'Muffin tin' },
  { id: 'long-garland', bucket: 'longterm', title: 'Year-round fresh garland rotation' },
  { id: 'long-ipad', bucket: 'longterm', title: "Kid-proof Summer's iPad" },
  { id: 'long-gmail', bucket: 'longterm', title: 'Gmail inbox zero & photo filing' },
  { id: 'long-journal', bucket: 'longterm', title: 'Journal writing' },
]

export const MONEY = {
  spent: 5400,
  meters: [
    { id: 'fixed', label: 'Fixed Costs', used: 4956, cap: 6742, target: 'Ramit 50–60%', tone: 'ok' as const },
    { id: 'guilt', label: 'Guilt-Free', used: 444, cap: 2210, target: 'Ramit 20–35%', tone: 'ok' as const },
    { id: 'groc', label: 'Groceries', used: 1656, cap: 1200, target: 'WATCH · over plan', tone: 'watch' as const },
  ],
  timberline: { saved: 0, goal: 2500, monarch: 2100, due: 'Jan 24' },
}

export const LADDER = [
  { step: 1, title: 'Timberline Trip', amount: '$2,500', when: 'Jan 24', note: 'Family mountain days' },
  { step: 2, title: 'Abby Fund', amount: '$3,500', when: 'Apr + 2026 tax refund', note: 'Next stepping stone' },
  { step: 3, title: '57th Ave Rental', amount: '$17,000', when: 'Jun 30', note: '~$9K roof in Apr' },
  { step: 4, title: 'Membership Savings', amount: '$8,000 / $12,000', when: 'Buffer', note: 'Keep the cushion glowing' },
  {
    step: 5,
    title: '1% Home Maintenance Sinking Fund',
    amount: '1% of home value',
    when: 'Ongoing',
    note: "1% of the value of the family's homes, set aside for ongoing home maintenance",
  },
]

export const MEALS = {
  kids: {
    title: 'Kids Dinner',
    blurb: 'Kid-first family plate. Simple, familiar, easy to share.',
  },
  bruce: { kcal: 1753, p: 193, f: 58, c: 113, note: 'Low-dairy · whole-food protein · station-friendly' },
  summer: {
    kcal: 2350,
    p: 130,
    f: 78,
    c: 280,
    note: 'Static mode at 2,350 kcal/day (Maintain Weight) for now while dialing in food quantities and preferred meals (Dynamic optional later)',
  },
  fallback: ['Costco Kirkland canned chicken', "Trader Joe's canned fish", 'Eggs', 'Cooked chicken'],
  bruceLine: 'Bruce · 1,753 kcal · 193g P · 58g F · 113g C · low-dairy whole-food protein',
  summerLine:
    'Summer · Static mode · 2,350 kcal/day (Maintain Weight) · 130g P · 78g F · 280g C · dialing in quantities and preferred meals · Dynamic optional later',
}

export const COUNTDOWNS = [
  {
    id: 'stl',
    days: '25 Days',
    date: 'Jan 14, 2027',
    title: 'GO! St. Louis Half Marathon',
    detail: '$100 early-bird deadline',
    art: 'arch' as const,
  },
  {
    id: 'ember',
    days: '27 Days',
    date: 'Jan 16, 2027',
    title: 'Green Ember Party',
    detail: 'Party day & return to Forest School',
    art: 'forest' as const,
  },
  {
    id: 'timber',
    days: '35 Days',
    date: 'Jan 24–27, 2027',
    title: 'Timberline Family Trip',
    detail: 'Lodge, snow, and mountain air',
    art: 'lodge' as const,
  },
  {
    id: 'missouri',
    days: 'Spring 2027',
    date: 'Spring 2027',
    title: 'Missouri Trip with Melissa',
    detail: 'Family adventure on the horizon',
    art: 'road' as const,
  },
]

export const BOTS = [
  {
    id: 'chief',
    name: 'Chief Bot & Summer’s Boss Bot',
    role: 'Hubs',
    status: 'ready' as const,
    watching: 'Pre-6 AM Standup + 60s Voice Brief + 3-Tier Autonomy: Do It / Prep & Show / Always Ask · All 9 Bot Interviews Complete',
    avatar: 'chief' as const,
  },
  {
    id: 'ramit',
    name: 'Ramit Bot',
    role: 'Money & Goal Ladder',
    status: 'amber' as const,
    watching: '3 Monarch goal fixes & Sunday audit',
    avatar: 'ramit' as const,
  },
  {
    id: 'meal',
    name: 'Meal Bot',
    role: 'Simple-First Meals & MacroFactor',
    status: 'ready' as const,
    watching: 'Kids-first plates and station-pack fallbacks',
    avatar: 'meal' as const,
  },
  {
    id: 'cal',
    name: 'Cal',
    role: 'Calendar & 14-Day Rolling Plan',
    status: 'amber' as const,
    watching: 'Deduplicate #meal-plans vs. 60s brief',
    avatar: 'cal' as const,
  },
  {
    id: 'school',
    name: 'Homeschool Bot',
    role: 'Annon & Cameron Sheets',
    status: 'ready' as const,
    watching: 'Print Reset, Word Work, and sticker letters',
    avatar: 'school' as const,
  },
  {
    id: 'mark',
    name: 'Mark',
    role: 'Buy/Sell Pipeline',
    status: 'amber' as const,
    watching: 'Peloton, Chariot, New Rug, Garage 100-item Giveaway · paused on FB Marketplace login',
    avatar: 'mark' as const,
  },
]

export const FUTURE_BOTS = [
  { id: 'vacation', name: 'Vacation Planner', role: 'Plug In Next' },
  { id: 'maint', name: 'Maintenance Bot', role: 'Plug In Next' },
]

export const DECISIONS = [
  {
    id: 'cal-summer',
    area: 'Calendar',
    title: 'Calendar edit access for Summer',
  },
  {
    id: 'meal-dedupe',
    area: 'Calendar',
    title: 'Deduplicate #meal-plans vs. 60s brief',
  },
  {
    id: 'todo-sheet',
    area: 'Family To-Dos',
    title: 'Tidy Family To-Do Sheet checkboxes & single-sheet routing',
  },
  {
    id: 'ramit-goals',
    area: 'Money',
    title: 'Ramit Goals Sheet & Monarch fixes',
  },
  {
    id: 'school-checkin',
    area: 'Homeschool',
    title: 'Evening check-in + Fri/Sat Brave Writer calendar split + combined print link',
  },
  {
    id: 'mark-fb',
    area: 'Buy / Sell',
    title: 'Mark FB Marketplace unlock',
  },
]

export const DRIVE_FOLDER = 'https://drive.google.com/drive/folders/1aVHBplC1_renP-1SJLmqurNdSD_ZEp78'
