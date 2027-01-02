import { useEffect, useMemo, useState } from 'react'
import { GROCERY_STORES, type GroceryStoreId } from '../shared/grocery-stores'
import { api, type GroceryItem, type GroceryListState, type SlotManifest } from './api'

export function GroceryDeck({ slot }: { slot: SlotManifest }) {
  const [list, setList] = useState<GroceryListState | null>(null)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('')
  const [note, setNote] = useState('')
  const [storeId, setStoreId] = useState<'' | GroceryStoreId>('')
  const [filter, setFilter] = useState<'all' | 'untagged' | GroceryStoreId>('all')
  const [editing, setEditing] = useState<GroceryItem | null>(null)

  async function refresh() {
    setList(await api.groceries())
  }

  useEffect(() => {
    void refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load groceries'))
  }, [])

  const items = useMemo(() => {
    const rows = list?.items ?? []
    if (filter === 'all') return rows
    if (filter === 'untagged') return rows.filter((item) => !item.storeId)
    return rows.filter((item) => item.storeId === filter)
  }, [list, filter])

  async function addItem() {
    if (!name.trim()) return
    await api.addGrocery({ name: name.trim(), quantity: quantity.trim() || undefined, note: note.trim() || undefined, storeId: storeId || undefined })
    setName('')
    setQuantity('')
    setNote('')
    await refresh()
  }

  async function saveEdit() {
    if (!editing) return
    await api.patchGrocery(editing.id, {
      name: editing.name,
      quantity: editing.quantity,
      note: editing.note,
      storeId: editing.storeId,
    })
    setEditing(null)
    await refresh()
  }

  return (
    <section className={`deck ${slot.visual.theme}`} data-deck={slot.id} id={`deck-${slot.id}`}>
      <div className="deck-hero">
        <div className="slot-icon" aria-hidden="true">
          {slot.visual.icon}
        </div>
        <div>
          <h2>Grocery List</h2>
          <p>{list ? `${list.openCount} to grab · one family list` : 'Opening the grocery list…'}</p>
        </div>
      </div>
      {error ? <p className="lock-copy">{error}</p> : null}

      <form
        className="grocery-add"
        onSubmit={(event) => {
          event.preventDefault()
          void addItem().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not add item'))
        }}
      >
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Add an item" aria-label="Item name" />
        <div className="grocery-add-row">
          <input value={quantity} onChange={(event) => setQuantity(event.target.value)} placeholder="Qty" aria-label="Quantity" />
          <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Note" aria-label="Note" />
        </div>
        <div className="store-pills" aria-label="Optional store tag">
          <button type="button" className={storeId === '' ? 'on' : ''} onClick={() => setStoreId('')}>
            Any store
          </button>
          {GROCERY_STORES.map((store) => (
            <button key={store.id} type="button" className={storeId === store.id ? 'on' : ''} onClick={() => setStoreId(store.id)}>
              {store.name}
            </button>
          ))}
        </div>
        <button type="submit" className="solid-btn">
          Add to the list
        </button>
      </form>

      <div className="store-pills filter-pills" aria-label="Optional store filter">
        <button type="button" className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>
          Whole list
        </button>
        <button type="button" className={filter === 'untagged' ? 'on' : ''} onClick={() => setFilter('untagged')}>
          No store yet
        </button>
        {GROCERY_STORES.map((store) => (
          <button key={store.id} type="button" className={filter === store.id ? 'on' : ''} onClick={() => setFilter(store.id)}>
            {store.name}
          </button>
        ))}
      </div>

      {list?.checkedCount ? (
        <button type="button" className="ghost-btn" onClick={() => void api.clearCheckedGroceries().then(() => refresh())}>
          Clear {list.checkedCount} checked
        </button>
      ) : null}

      <div className="grocery-groups">
        {items.map((item) => (
          <div className={`grocery-item ${item.checked ? 'is-on' : ''}`} key={item.id}>
            <button
              type="button"
              className="grocery-check"
              aria-pressed={item.checked}
              onClick={() => void api.patchGrocery(item.id, { checked: !item.checked }).then(() => refresh())}
            >
              {item.checked ? '✓' : ''}
            </button>
            <button type="button" className="grocery-copy" onClick={() => setEditing(item)}>
              <strong>{item.name}</strong>
              <span>
                {[item.quantity, item.note, item.storeId ? GROCERY_STORES.find((store) => store.id === item.storeId)?.name : 'Any store']
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </button>
          </div>
        ))}
      </div>

      {editing ? (
        <div className="sheet-backdrop" onClick={() => setEditing(null)}>
          <div className="sheet" onClick={(event) => event.stopPropagation()} role="dialog" aria-label="Edit grocery item">
            <h3>Edit item</h3>
            <label>
              Name
              <input value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} />
            </label>
            <label>
              Quantity
              <input value={editing.quantity ?? ''} onChange={(event) => setEditing({ ...editing, quantity: event.target.value })} />
            </label>
            <label>
              Note
              <input value={editing.note ?? ''} onChange={(event) => setEditing({ ...editing, note: event.target.value })} />
            </label>
            <div className="store-pills">
              <button type="button" className={!editing.storeId ? 'on' : ''} onClick={() => setEditing({ ...editing, storeId: '' })}>
                Any store
              </button>
              {GROCERY_STORES.map((store) => (
                <button key={store.id} type="button" className={editing.storeId === store.id ? 'on' : ''} onClick={() => setEditing({ ...editing, storeId: store.id })}>
                  {store.name}
                </button>
              ))}
            </div>
            <div className="edit-actions">
              <button type="button" className="solid-btn" onClick={() => void saveEdit()}>
                Save
              </button>
              <button
                type="button"
                className="ghost-btn"
                onClick={() =>
                  void api.deleteGrocery(editing.id).then(() => {
                    setEditing(null)
                    return refresh()
                  })
                }
              >
                Delete
              </button>
              <button type="button" className="ghost-btn" onClick={() => setEditing(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
