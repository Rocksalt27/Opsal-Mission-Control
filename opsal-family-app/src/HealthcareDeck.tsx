import { useEffect, useState } from 'react'
import { api, type HealthcareState, type SlotManifest } from './api'

function statusLabel(status: string): string {
  return status === 'up_to_date' ? 'Up to Date' : status === 'due_soon' ? 'Due Soon' : 'Overdue'
}

export function HealthcareDeck({ slot, reloadToken }: { slot: SlotManifest; reloadToken?: number }) {
  const [state, setState] = useState<HealthcareState | null>(null)
  const [tab, setTab] = useState<'profiles' | 'visits' | 'vaccines' | 'insurance' | 'drive'>('profiles')
  const [error, setError] = useState('')
  const [folderUrl, setFolderUrl] = useState('')
  const [editName, setEditName] = useState<Record<string, string>>({})
  const [vaccineDraft, setVaccineDraft] = useState({ personId: '', vaccine: '', spacingWindow: '' })
  const [docUrls, setDocUrls] = useState<Record<string, string>>({})

  async function refresh() {
    const next = await api.healthcare()
    setState(next)
    setFolderUrl(next.driveFolderUrl)
    setEditName(Object.fromEntries(next.profiles.map((profile) => [profile.id, profile.displayName])))
    setDocUrls(Object.fromEntries(next.profiles.map((profile) => [profile.id, profile.driveDocUrl])))
    if (!vaccineDraft.personId) {
      const firstKid = next.profiles.find((profile) => profile.role === 'child')
      if (firstKid) setVaccineDraft((current) => ({ ...current, personId: firstKid.id }))
    }
  }

  useEffect(() => {
    void refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load Healthcare Hub'))
  }, [reloadToken])

  return (
    <section className={`deck ${slot.visual.theme}`} data-deck={slot.id} id={`deck-${slot.id}`}>
      <div className="deck-hero">
        <div className="slot-icon" aria-hidden="true">
          {slot.visual.icon}
        </div>
        <div>
          <h2>Family Healthcare Hub</h2>
          <p>Profiles, preventative care, custom vaccine plans, and the insurance transition workspace.</p>
        </div>
      </div>
      {error ? <p className="lock-copy">{error}</p> : null}
      {state ? <p className="health-template">{state.templateLabel}</p> : null}

      <div className="bucket-tabs">
        {(['profiles', 'visits', 'vaccines', 'insurance', 'drive'] as const).map((id) => (
          <button key={id} type="button" className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {id === 'profiles' ? 'Profiles' : id === 'visits' ? 'Preventative' : id === 'vaccines' ? 'Vaccines' : id === 'insurance' ? 'Insurance' : 'Drive'}
          </button>
        ))}
      </div>

      {tab === 'profiles' && state
        ? state.profiles.map((profile) => (
            <article className="kid-sheet" key={profile.id}>
              <p className="kicker">
                {profile.ageLabel}
                {profile.template ? ` · ${state.templateLabel}` : ''}
              </p>
              <h3>{profile.displayName}</h3>
              <p>PCP {profile.pcp}</p>
              <p className="note">
                {profile.clinic} · {profile.contact}
              </p>
              <p className="note">
                Insurance {profile.insuranceId} · {profile.insuranceNotes}
              </p>
              <p className="note">Allergies / notes: {profile.allergies}</p>
              {profile.driveDocUrl ? (
                <a className="text-link" href={profile.driveDocUrl} target="_blank" rel="noreferrer">
                  Open shared health doc
                </a>
              ) : (
                <p className="note">Shared health doc awaiting link</p>
              )}
              {profile.id === 'son' ? (
                <form
                  className="theme-form"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void api.patchHealthProfile(profile.id, { displayName: editName[profile.id] }).then(() => refresh())
                  }}
                >
                  <label>
                    Editable name
                    <input value={editName[profile.id] ?? ''} onChange={(event) => setEditName({ ...editName, [profile.id]: event.target.value })} />
                  </label>
                  <button type="submit" className="solid-btn">
                    Save name
                  </button>
                </form>
              ) : null}
            </article>
          ))
        : null}

      {tab === 'visits' && state
        ? state.visits.map((visit) => (
            <article className="kid-sheet" key={visit.id}>
              <p className="kicker">
                {visit.personName} · {statusLabel(visit.status)}
              </p>
              <h3>{visit.title}</h3>
              <p>
                Last visit {visit.lastVisit ?? 'awaiting'} · next due {visit.nextDueDate ?? 'awaiting'}
              </p>
              {visit.template ? <p className="note">{state.templateLabel}</p> : null}
              <button type="button" className="solid-btn" onClick={() => void api.logHealthVisit(visit.id).then(() => refresh())}>
                Log visit
              </button>
            </article>
          ))
        : null}

      {tab === 'vaccines' && state ? (
        <>
          <p className="note">Custom spaced-out plans only. Nothing here forces a standard schedule.</p>
          {state.profiles
            .filter((profile) => profile.role === 'child')
            .map((child) => (
              <article className="rewards-card" key={child.id}>
                <p className="kicker">{child.displayName}</p>
                {state.vaccines
                  .filter((item) => item.personId === child.id)
                  .map((item) => (
                    <article className="kid-sheet" key={item.id}>
                      <h3>
                        {item.vaccine} · {item.dose}
                      </h3>
                      <p>
                        {item.completedDate ? `Completed ${item.completedDate}` : `Planned ${item.plannedTargetDate ?? 'awaiting date'}`}
                      </p>
                      <p className="note">
                        {item.spacingWindow} · {item.clinic}
                      </p>
                      {item.template ? <p className="note">{state.templateLabel}</p> : null}
                      <button
                        type="button"
                        className="solid-btn"
                        onClick={() => void api.patchHealthVaccine(item.id, { status: 'completed', completedDate: state.today }).then(() => refresh())}
                      >
                        Mark completed
                      </button>
                    </article>
                  ))}
              </article>
            ))}
          <form
            className="theme-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (!vaccineDraft.vaccine.trim() || !vaccineDraft.personId) return
              void api
                .createHealthVaccine({
                  personId: vaccineDraft.personId,
                  vaccine: vaccineDraft.vaccine.trim(),
                  spacingWindow: vaccineDraft.spacingWindow.trim() || 'Custom spacing window',
                  status: 'planned',
                })
                .then(() => {
                  setVaccineDraft({ ...vaccineDraft, vaccine: '', spacingWindow: '' })
                  return refresh()
                })
            }}
          >
            <p className="kicker">Add a custom planned dose</p>
            <label>
              Child
              <select value={vaccineDraft.personId} onChange={(event) => setVaccineDraft({ ...vaccineDraft, personId: event.target.value })}>
                {state.profiles
                  .filter((profile) => profile.role === 'child')
                  .map((child) => (
                    <option key={child.id} value={child.id}>
                      {child.displayName}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Vaccine / dose
              <input value={vaccineDraft.vaccine} onChange={(event) => setVaccineDraft({ ...vaccineDraft, vaccine: event.target.value })} />
            </label>
            <label>
              Spacing window
              <input value={vaccineDraft.spacingWindow} onChange={(event) => setVaccineDraft({ ...vaccineDraft, spacingWindow: event.target.value })} />
            </label>
            <button type="submit" className="solid-btn">
              Add to custom plan
            </button>
          </form>
        </>
      ) : null}

      {tab === 'insurance' && state ? (
        <>
          <article className="rewards-card">
            <p className="kicker">Regence to Kaiser</p>
            <h3>Transition workspace</h3>
            <div className="health-compare">
              {state.insurance.map((row) => (
                <div className="health-compare-row" key={row.id}>
                  <strong>{row.category}</strong>
                  <span>
                    <em>Regence</em> {row.regence}
                  </span>
                  <span>
                    <em>Kaiser</em> {row.kaiser}
                  </span>
                  {row.notes && row.notes !== state.templateLabel ? <p className="note">{row.notes}</p> : null}
                </div>
              ))}
            </div>
            <p className="note">{state.templateLabel}. A future Healthcare Bot can fill these rows.</p>
          </article>
          <article className="rewards-card">
            <p className="kicker">Transition checklist</p>
            {state.checklist.map((item) => (
              <button key={item.id} type="button" className={`check-row ${item.done ? 'is-on' : ''}`} onClick={() => void api.toggleHealthChecklist(item.id).then(() => refresh())}>
                <span className="check-box">{item.done ? '✓' : ''}</span>
                <span className="check-copy">
                  <span>{item.title}</span>
                </span>
              </button>
            ))}
          </article>
        </>
      ) : null}

      {tab === 'drive' && state ? (
        <form
          className="theme-form"
          onSubmit={(event) => {
            event.preventDefault()
            void api.saveHealthDrive({ driveFolderUrl: folderUrl, driveFolderLabel: 'Family Healthcare' }).then(() => refresh())
          }}
        >
          <p className="kicker">Shared Google Drive</p>
          <h3>{state.driveFolderLabel}</h3>
          {state.driveFolderUrl ? (
            <a className="text-link" href={state.driveFolderUrl} target="_blank" rel="noreferrer">
              Open Family Healthcare folder
            </a>
          ) : (
            <p className="note">Folder link awaiting records</p>
          )}
          <label>
            Family Healthcare folder URL
            <input value={folderUrl} onChange={(event) => setFolderUrl(event.target.value)} placeholder="Paste the shared folder link" />
          </label>
          <button type="submit" className="solid-btn">
            Save Drive folder
          </button>
          {state.profiles.map((profile) => (
            <label key={profile.id}>
              {profile.displayName} health doc
              <input
                value={docUrls[profile.id] ?? ''}
                onChange={(event) => setDocUrls({ ...docUrls, [profile.id]: event.target.value })}
                placeholder="Paste the shared health doc link"
              />
              <button
                type="button"
                className="ghost-btn"
                onClick={() => void api.patchHealthProfile(profile.id, { driveDocUrl: docUrls[profile.id] ?? '' }).then(() => refresh())}
              >
                Save {profile.displayName} doc link
              </button>
            </label>
          ))}
        </form>
      ) : null}
    </section>
  )
}
