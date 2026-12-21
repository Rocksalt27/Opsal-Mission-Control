import type { BucketId } from './types'

export type WinItem = { id: string; title: string; hint: string }
export type WeekTodo = { id: string; when: string; title: string }
export type HorizonTodo = { id: string; bucket: BucketId; title: string }
export type MoneyMeter = {
  id: string
  label: string
  used: number
  cap: number
  target: string
  tone: 'ok' | 'watch'
}
export type LadderStep = { step: number; title: string; amount: string; when: string; note: string }
export type MealPerson = {
  name: string
  kcal: number
  p: number
  f: number
  c: number
  note: string
}
export type SchoolKid = {
  id: string
  kicker: string
  title: string
  lines: string[]
  letter?: string
  badges?: string[]
  letters?: { letter: string; earned: boolean }[]
}
export type CountdownItem = {
  id: string
  days: string
  date: string
  title: string
  detail: string
  art: 'arch' | 'forest' | 'lodge' | 'road'
}
export type BotItem = {
  id: string
  name: string
  role: string
  status: 'ready' | 'amber'
  watching: string
  avatar: 'chief' | 'ramit' | 'meal' | 'cal' | 'school' | 'mark'
}
export type DecisionItem = { id: string; area: string; title: string }

export type BoardPayload = {
  statusPills: string[]
  winsKicker: string
  wins: WinItem[]
  weekTodos: WeekTodo[]
  horizonTodos: HorizonTodo[]
  money: {
    spent: number
    spendCap: number
    meters: MoneyMeter[]
    timberline: { saved: number; goal: number; monarch: number; due: string }
    uncategorizedLabel: string
    uncategorized: string
    timberlineLabel: string
    monarchLabel: string
    caption: string
    snapshotBlurb: string
    metersNote: string
    siennaBudget: string
  }
  ladder: LadderStep[]
  northStar: { title: string; note: string }
  meals: {
    kids: { title: string; blurb: string }
    bruce: MealPerson
    summer: MealPerson
    fallback: string[]
    bruceLine: string
    summerLine: string
    coming: string
  }
  streak: { kicker: string; title: string; range: string }
  school: {
    blurb: string
    driveFolder: string
    driveLabel: string
    kids: SchoolKid[]
  }
  countdowns: CountdownItem[]
  bots: BotItem[]
  futureBots: { id: string; name: string; role: string }[]
  decisions: DecisionItem[]
}
