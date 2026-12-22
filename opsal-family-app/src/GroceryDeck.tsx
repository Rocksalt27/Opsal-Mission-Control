import { useEffect, useMemo, useState } from 'react'
import { GROCERY_STORES, type GroceryStoreId } from '../shared/grocery-stores'
import { api, type GroceryItem, type GroceryListState, type SlotManifest } from './api'

export function GroceryDeck({ slot }: { slot: SlotManifest }) {
  const [list, setList] = useState<GroceryListState | null>(null)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('')
  const [note, setNote] = useState('')
  const [storeId, setStoreId] = useState<GroceryStoreId>('fred-meyer')
  const [filter, setFilter] = useState<'all' | GroceryStoreId>('all')
  const [editing, setEditing] = useState<GroceryItem | null>(null)

  async function refresh() {
    setList(await api.groceries())
  }

  useEffect(() => {
    void refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load groceries'))
  }, [])

  const groups = useMemo(() => {
    if (!list) return []
    return list.groups.filter((group) => filter === 'all' || group.id === filter)
  }, [list, filter])

  async function addItem() {
    if (!name.trim()) return
    await api.addGrocery({ name: name.trim(), quantity: quantity.trim() || undefined, note: note.trim() || undefined, storeId })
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
          <p>{list ? `${list.openCount} to grab · grouped by store` : 'Opening the grocery list…'}</p>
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
        <div className="store-pills" role="listbox" aria-label="Store tag">
          {GROCERY_STORES.map((store) => (
            <button
              key={store.id}
              type="button"
              className={storeId === store.id ? 'on' : ''}
              onClick={() => setStoreId(store.id)}
            >
              {store.name}
              <small>{store.badge}</small>
            </button>
          ))}
        </div>
        <button type="submit" className="solid-btn">
          Add to {GROCERY_STORES.find((store) => store.id === storeId)?.name}
        </button>
      </form>

      <div className="store-pills filter-pills" aria-label="Filter by store">
        <button type="button" className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>
          All stores
        </button>
        {(list?.stores ?? GROCERY_STORES).map((store) => (
          <button key={store.id} type="button" className={filter === store.id ? 'on' : ''} onClick={() => setFilter(store.id as GroceryStoreId)}>
            {store.name}
            {'openCount' in store ? ` · ${store.openCount}` : ''}
          </button>
        ))}
      </div>

      {list?.checkedCount ? (
        <button
          type="button"
          className="ghost-btn"
          onClick={() => void api.clearCheckedGroceries().then(() => refresh())}
        >
          Clear {list.checkedCount} checked
        </button>
      ) : null}

      <div className="grocery-groups">
        {groups.map((group) => (
          <article className="grocery-group" key={group.id}>
            <header>
              <div>
                <h3>{group.name}</h3>
                <p>
                  {group.badge} · {group.openCount} open
                </p>
              </div>
              <div className="fulfillment-toggle" role="group" aria-label={`${group.name} delivery or pickup`}>
                <button
                  type="button"
                  className={group.fulfillment === 'pickup' ? 'on' : ''}
                  onClick={() => void api.setStoreFulfillment(group.id, 'pickup').then(() => refresh())}
                >
                  Pickup
                </button>
                <button
                  type="button"
                  className={group.fulfillment === 'delivery' ? 'on' : ''}
                  onClick={() => void api.setStoreFulfillment(group.id, 'delivery').then(() => refresh())}
                >
                  Delivery
                </button>
              </div>
            </header>
            {group.items.length === 0 ? <p className="note">Nothing tagged for this store yet.</p> : null}
            {group.items.map((item) => (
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
                    {[item.quantity, item.note].filter(Boolean).join(' · ') || 'Tap to edit'}
                  </span>
                </button>
              </div>
            ))}
          </article>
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
              {GROCERY_STORES.map((store) => (
                <button
                  key={store.id}
                  type="button"
                  className={editing.storeId === store.id ? 'on' : ''}
                  onClick={() => setEditing({ ...editing, storeId: store.id })}
                >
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
                onClick={() => void api.deleteGrocery(editing.id).then(() => {
                  setEditing(null)
                  return refresh()
                })}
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
