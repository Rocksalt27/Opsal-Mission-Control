import { useEffect, useState } from 'react'
import { api, type FamilyTodo, type SlotManifest } from './api'

export function TodosDeck({
  slot,
  reloadToken,
  onChanged,
}: {
  slot: SlotManifest
  reloadToken?: number
  onChanged: () => Promise<void> | void
  burst?: boolean
  dispatches?: unknown
  onCelebrate?: () => void
  onOpenHub?: () => void
  onDemoAppointment?: () => void
}) {
  const [todos, setTodos] = useState<FamilyTodo[]>([])
  const [battleIds, setBattleIds] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [error, setError] = useState('')

  async function refresh() {
    const [state, battle] = await Promise.all([api.todosMaintenance(), api.battleList()])
    setTodos(state.todos.filter((todo) => todo.status !== 'done'))
    setBattleIds(battle.itemIds)
  }

  useEffect(() => {
    void refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load to-dos'))
  }, [reloadToken])

  async function addTodo() {
    const title = draft.trim()
    if (!title) return
    await api.createFamilyTodo({ title, ownerId: 'shared', assignee: 'shared' })
    setDraft('')
    await refresh()
    await onChanged()
  }

  async function move(id: string, direction: -1 | 1 | 'top') {
    const ids = todos.map((todo) => todo.id)
    const index = ids.indexOf(id)
    if (index < 0) return
    ids.splice(index, 1)
    const nextIndex = direction === 'top' ? 0 : Math.max(0, Math.min(ids.length, index + direction))
    ids.splice(nextIndex, 0, id)
    const state = await api.reorderFamilyTodos(ids)
    setTodos(state.todos.filter((todo) => todo.status !== 'done'))
  }

  async function toggleBattle(id: string) {
    const next = battleIds.includes(id) ? battleIds.filter((item) => item !== id) : [...battleIds, id]
    const saved = await api.saveBattleList(next)
    setBattleIds(saved.itemIds)
    await onChanged()
  }

  return (
    <section className="todo-simple" data-deck={slot.id} aria-label="Master To-Do List">
      <h2>Master To-Do List</h2>
      {error ? <p className="lock-copy">{error}</p> : null}
      <form
        className="todo-capture"
        onSubmit={(event) => {
          event.preventDefault()
          void addTodo().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not add that to-do'))
        }}
      >
        <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Add to-do..." aria-label="Add to-do" />
        <button type="submit" className="solid-btn">
          Add
        </button>
      </form>
      <ol className="todo-lines">
        {todos.map((todo) => (
          <li key={todo.id} className="todo-line">
            <button
              type="button"
              className="check-box"
              aria-label={`Complete ${todo.title}`}
              onClick={() => void api.completeFamilyTodo(todo.id).then(() => refresh()).then(() => onChanged())}
            />
            {editing === todo.id ? (
              <input
                value={editTitle}
                aria-label="Edit to-do"
                onChange={(event) => setEditTitle(event.target.value)}
                onBlur={() => {
                  if (editTitle.trim()) void api.patchFamilyTodo(todo.id, { title: editTitle.trim() }).then(() => refresh())
                  setEditing(null)
                }}
              />
            ) : (
              <button type="button" className="todo-title" onClick={() => { setEditing(todo.id); setEditTitle(todo.title) }}>
                {todo.title}
              </button>
            )}
            <span className="todo-line-actions">
              <button type="button" className={battleIds.includes(todo.id) ? 'solid-btn' : 'ghost-btn'} onClick={() => void toggleBattle(todo.id)}>
                {battleIds.includes(todo.id) ? 'On battle list' : 'Battle'}
              </button>
              <button
                type="button"
                className={todo.assignee === 'bot' ? 'solid-btn' : 'ghost-btn'}
                onClick={() =>
                  void api
                    .patchFamilyTodo(todo.id, { assignee: todo.assignee === 'bot' ? 'shared' : 'bot', ownerId: 'shared' })
                    .then(() => refresh())
                    .then(() => onChanged())
                }
              >
                Bot
              </button>
              <button type="button" className="ghost-btn" aria-label={`Move ${todo.title} up`} onClick={() => void move(todo.id, -1)}>
                Up
              </button>
              <button type="button" className="ghost-btn" aria-label={`Move ${todo.title} down`} onClick={() => void move(todo.id, 1)}>
                Down
              </button>
              <button type="button" className="ghost-btn" onClick={() => void move(todo.id, 'top')}>
                Top
              </button>
              <button type="button" className="ghost-btn" onClick={() => void api.deleteFamilyTodo(todo.id).then(() => refresh()).then(() => onChanged())}>
                Delete
              </button>
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}
