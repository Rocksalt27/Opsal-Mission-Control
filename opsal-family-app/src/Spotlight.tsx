import { useState } from 'react'
import { api, type SpotlightState } from './api'

function urgencyLabel(urgency: string): string {
  return urgency === 'overdue' ? 'Overdue' : urgency === 'today' ? 'Today' : 'Soon'
}

export function Spotlight({
  state,
  onJump,
  onChanged,
}: {
  state: SpotlightState | null
  onJump: (moduleId: string) => void
  onChanged: () => Promise<void> | void
}) {
  const [expanded, setExpanded] = useState(false)
  if (!state) return null
  const visible = expanded ? state.items : state.items.slice(0, state.previewCount)
  if (state.items.length === 0) {
    return (
      <section className="spotlight" aria-label="Imminent and needs attention">
        <p className="kicker">Imminent / Needs Attention</p>
        <p className="note">Nothing urgent in the next 7 days.</p>
      </section>
    )
  }

  return (
    <section className="spotlight" aria-label="Imminent and needs attention">
      <div className="spotlight-head">
        <div>
          <p className="kicker">Imminent / Needs Attention</p>
          <h2>{state.items.length} item{state.items.length === 1 ? '' : 's'} need a look</h2>
        </div>
        {state.items.length > state.previewCount ? (
          <button type="button" className="ghost-btn" onClick={() => setExpanded((value) => !value)}>
            {expanded ? 'Show less' : 'View all upcoming'}
          </button>
        ) : null}
      </div>
      <div className="spotlight-list">
        {visible.map((item) => (
          <article className={`spotlight-row ${item.urgency}`} key={item.id}>
            <span className={`spotlight-badge ${item.urgency}`}>{urgencyLabel(item.urgency)}</span>
            <div className="spotlight-copy">
              <strong>{item.title}</strong>
              <span>
                <button type="button" className="text-link" onClick={() => onJump(item.moduleId)}>
                  {item.moduleLabel}
                </button>
                {' · '}
                {item.owner}
                {item.dueDate ? ` · ${item.dueDate}` : ''}
              </span>
            </div>
            <div className="spotlight-actions">
              {item.action === 'done' ? (
                <button type="button" className="solid-btn" onClick={() => void api.completeSpotlight(item.id).then(() => onChanged())}>
                  Done
                </button>
              ) : (
                <button type="button" className="solid-btn" onClick={() => onJump(item.moduleId)}>
                  Review
                </button>
              )}
              <button type="button" className="ghost-btn" onClick={() => void api.dismissSpotlight(item.id).then(() => onChanged())}>
                Dismiss
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
