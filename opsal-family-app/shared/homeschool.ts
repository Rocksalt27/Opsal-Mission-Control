/** Homeschool Studio V1: kids, printable sheets, rewards, and printer settings. */

export const HOMESCHOOL_KIDS = ['son', 'cameron'] as const
export type HomeschoolKidId = (typeof HOMESCHOOL_KIDS)[number]

export type HomeschoolKid = {
  id: HomeschoolKidId
  name: string
  age: number
  blurb: string
}

export const HOMESCHOOL_KID_PROFILES: HomeschoolKid[] = [
  { id: 'son', name: 'Son', age: 8, blurb: 'Structured 20-minute daily lesson with a checklist and workspace.' },
  { id: 'cameron', name: 'Cameron', age: 4, blurb: 'Letter practice plus bonus exercises because she finishes quickly.' },
]

export type SheetTask = {
  id: string
  label: string
  minutes?: number
}

export type HomeschoolSheetContent = {
  kidId: HomeschoolKidId
  date: string
  title: string
  durationMinutes: number
  letterOfTheDay?: string
  checklist: SheetTask[]
  workspacePrompt: string
  bonusExercises: SheetTask[]
  sourceNote?: string
}

export type RewardProject = {
  id: string
  title: string
  starsNeeded: number
  unlocked: boolean
}

export const DEFAULT_INTEREST_THEME = 'Goat Simulator 3'

export const DEFAULT_REWARD_PROJECTS: Array<Omit<RewardProject, 'unlocked'>> = [
  { id: 'goat-barn', title: 'Goat barn blueprint', starsNeeded: 3 },
  { id: 'goat-comic', title: 'Silly goat comic strip', starsNeeded: 6 },
  { id: 'goat-course', title: 'Goat Simulator 3 obstacle course', starsNeeded: 10 },
  { id: 'goat-parade', title: 'Family goat parade poster', starsNeeded: 15 },
]

export function isHomeschoolKidId(value: string): value is HomeschoolKidId {
  return (HOMESCHOOL_KIDS as readonly string[]).includes(value)
}

export function kidProfile(id: HomeschoolKidId): HomeschoolKid {
  return HOMESCHOOL_KID_PROFILES.find((kid) => kid.id === id)!
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

export function letterForDate(date: string): string {
  const day = Number(date.replaceAll('-', '')) || 0
  return LETTERS[day % LETTERS.length] ?? 'A'
}

export function defaultSheet(kidId: HomeschoolKidId, date: string): HomeschoolSheetContent {
  if (kidId === 'son') {
    return {
      kidId,
      date,
      title: "Son's 20-minute morning lesson",
      durationMinutes: 20,
      checklist: [
        { id: 'read', label: 'Read for 5 minutes', minutes: 5 },
        { id: 'math', label: 'Math warm-up: 8 problems', minutes: 5 },
        { id: 'write', label: 'Handwriting: copy today’s sentence', minutes: 5 },
        { id: 'science', label: 'Science question of the day', minutes: 3 },
        { id: 'tidy', label: 'Tidy the workspace', minutes: 2 },
      ],
      workspacePrompt: 'Use this space for math work, the copied sentence, and the science answer.',
      bonusExercises: [],
      sourceNote: 'Starter sheet until Homeschool Bot syncs the Drive curriculum.',
    }
  }
  const letter = letterForDate(date)
  return {
    kidId,
    date,
    title: `Cameron's letter ${letter} morning sheet`,
    durationMinutes: 15,
    letterOfTheDay: letter,
    checklist: [
      { id: 'trace', label: `Trace uppercase and lowercase ${letter}` },
      { id: 'sound', label: `Say the sound for ${letter}` },
      { id: 'find', label: `Find 3 things that start with ${letter}` },
    ],
    workspacePrompt: `Practice writing ${letter} on the lines.`,
    bonusExercises: [
      { id: 'bonus-color', label: `Color a big ${letter}` },
      { id: 'bonus-hunt', label: `Letter hunt: find ${letter} around the room` },
      { id: 'bonus-air', label: `Write ${letter} in the air, then on paper again` },
    ],
    sourceNote: 'Bonus exercises included because Cameron finishes quickly.',
  }
}

export function projectsForStars(stars: number): RewardProject[] {
  return DEFAULT_REWARD_PROJECTS.map((project) => ({ ...project, unlocked: stars >= project.starsNeeded }))
}
