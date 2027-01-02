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
  const [selected, setSelected] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [editDate, setEditDate] = useState('')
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
  }

  async function removeFromBattle(id: string) {
    const saved = await api.saveBattleList(battleIds.filter((item) => item !== id))
    setBattleIds(saved.itemIds)
    await onChanged()
  }

  async function addSelected() {
    const saved = await api.saveBattleList([...battleIds, ...selected])
    setBattleIds(saved.itemIds)
    setSelected([])
    await onChanged()
  }

  async function saveEdit(id: string) {
    const title = editTitle.trim()
    if (!title) return
    await api.patchFamilyTodo(id, { title, notes: editNotes.trim(), scheduledDate: editDate || null })
    setEditing(null)
    await refresh()
    await onChanged()
  }

  const pending = selected.filter((id) => !battleIds.includes(id))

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
        <button type="submit" className="todo-text-btn">
          Add
        </button>
      </form>
      <ol className="todo-lines">
        {todos.map((todo) => {
          const onBattle = battleIds.includes(todo.id)
          const checked = onBattle || selected.includes(todo.id)
          return (
            <li key={todo.id} className="todo-line">
              <input
                type="checkbox"
                className="todo-check"
                checked={checked}
                aria-label={`${checked ? 'Unselect' : 'Select'} ${todo.title}`}
                onChange={() => {
                  if (onBattle) {
                    void removeFromBattle(todo.id).catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not update the battle list'))
                    return
                  }
                  setSelected((current) => (current.includes(todo.id) ? current.filter((id) => id !== todo.id) : [...current, todo.id]))
                }}
              />
              {editing === todo.id ? (
                <form
                  className="todo-edit"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void saveEdit(todo.id).catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not save that to-do'))
                  }}
                >
                  <input value={editTitle} aria-label="Edit title" onChange={(event) => setEditTitle(event.target.value)} />
                  <textarea value={editNotes} aria-label="Context note" placeholder="Optional note" onChange={(event) => setEditNotes(event.target.value)} />
                  <label className="todo-date">
                    Scheduled day
                    <input type="date" value={editDate} aria-label="Scheduled day" onChange={(event) => setEditDate(event.target.value)} />
                  </label>
                  <span className="todo-line-actions">
                    <button type="submit" className="todo-text-btn">
                      Save
                    </button>
                    <button type="button" className="todo-text-btn" onClick={() => setEditing(null)}>
                      Cancel
                    </button>
                    <button type="button" className="todo-text-btn" onClick={() => setEditDate('')}>
                      Clear day
                    </button>
                    <button
                      type="button"
                      className="todo-text-btn"
                      onClick={() => void api.completeFamilyTodo(todo.id).then(() => refresh()).then(() => onChanged())}
                    >
                      Done
                    </button>
                    <button type="button" className="todo-text-btn" onClick={() => void api.deleteFamilyTodo(todo.id).then(() => refresh()).then(() => onChanged())}>
                      Delete
                    </button>
                  </span>
                </form>
              ) : (
                <button
                  type="button"
                  className="todo-title"
                  onClick={() => {
                    setEditing(todo.id)
                    setEditTitle(todo.title)
                    setEditNotes(todo.notes)
                    setEditDate(todo.scheduledDate ?? '')
                  }}
                >
                  <span>{todo.title}</span>
                  {todo.notes ? <small>{todo.notes}</small> : null}
                  {todo.scheduledDate ? <small>{todo.scheduledDate}</small> : null}
                  {onBattle ? <small>On Battle List</small> : null}
                </button>
              )}
            </li>
          )
        })}
      </ol>
      {pending.length ? (
        <div className="todo-batch">
          <button type="button" className="todo-text-btn" onClick={() => void addSelected().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not update the battle list'))}>
            Add to Battle List ({pending.length})
          </button>
          <button type="button" className="todo-text-btn" onClick={() => setSelected([])}>
            Clear
          </button>
        </div>
      ) : null}
    </section>
  )
}
