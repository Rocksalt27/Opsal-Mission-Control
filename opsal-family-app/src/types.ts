export type Mode = 'today' | 'horizon'

export type BucketId = 'dated' | 'shared' | 'purchase' | 'longterm'

export type DecisionVote = 'approve' | 'discuss' | 'later'

export type CustomTodo = {
  id: string
  text: string
  bucket: BucketId
}

export type BoardState = {
  checks: Record<string, boolean>
  customTodos: CustomTodo[]
  otShifts: number[]
  decisions: Record<string, DecisionVote>
  mode: Mode
  bucket: BucketId
}

export type DeckId = 'wins' | 'money' | 'meals' | 'school' | 'horizon' | 'bots'
