import { useEffect, useState } from 'react'
import { api, type HomeschoolSheet, type HomeschoolStudioState, type SlotManifest } from './api'

function printUrl(date: string, kid: string) {
  return `/api/homeschool/print?date=${encodeURIComponent(date)}&kid=${encodeURIComponent(kid)}`
}

function pdfUrl(date: string, kid: string) {
  return `/api/homeschool/pdf?date=${encodeURIComponent(date)}&kid=${encodeURIComponent(kid)}`
}

export function HomeschoolDeck({ slot }: { slot: SlotManifest }) {
  const [studio, setStudio] = useState<HomeschoolStudioState | null>(null)
  const [error, setError] = useState('')
  const [theme, setTheme] = useState('Goat Simulator 3')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [curriculumFolderUrl, setCurriculumFolderUrl] = useState('')
  const [rewardsSheetUrl, setRewardsSheetUrl] = useState('')
  const [printerName, setPrinterName] = useState('Home printer')
  const [printerNotes, setPrinterNotes] = useState('')
  const [printBridgeUrl, setPrintBridgeUrl] = useState('')

  async function refresh() {
    const next = await api.homeschool()
    setStudio(next)
    setTheme(next.rewards.interestTheme)
    setCurriculumFolderUrl(next.settings.curriculumFolderUrl)
    setRewardsSheetUrl(next.settings.rewardsSheetUrl)
    setPrinterName(next.settings.printerName)
    setPrinterNotes(next.settings.printerNotes)
    setPrintBridgeUrl(next.settings.printBridgeUrl)
  }

  useEffect(() => {
    void refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load Homeschool Studio'))
  }, [])

  async function openPrint(kid: string) {
    if (!studio) return
    window.open(printUrl(studio.today, kid), '_blank', 'noopener')
    if (studio.settings.printBridgeUrl) {
      void fetch(studio.settings.printBridgeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: studio.today, kid, printerName: studio.settings.printerName }),
      }).catch(() => undefined)
    }
  }

  return (
    <section className={`deck ${slot.visual.theme}`} data-deck={slot.id} id={`deck-${slot.id}`}>
      <div className="deck-hero">
        <div className="slot-icon" aria-hidden="true">
          {slot.visual.icon}
        </div>
        <div>
          <h2>Homeschool Studio</h2>
          <p>{studio ? `Morning sheets for ${studio.today}` : 'Opening today’s sheets…'}</p>
        </div>
      </div>
      {error ? <p className="lock-copy">{error}</p> : null}

      {studio ? (
        <>
          <div className="print-hero">
            <button type="button" className="solid-btn print-both" onClick={() => void openPrint('both')}>
              Print Both Morning Sheets
            </button>
            <button type="button" className="ghost-btn" onClick={() => setSettingsOpen((value) => !value)}>
              Home Printer Settings
            </button>
          </div>

          {settingsOpen ? (
            <form
              className="printer-form"
              onSubmit={(event) => {
                event.preventDefault()
                void api
                  .saveHomeschoolSettings({
                    curriculumFolderUrl,
                    rewardsSheetUrl,
                    printerName,
                    printerNotes,
                    printBridgeUrl,
                    interestTheme: theme,
                  })
                  .then(() => refresh())
              }}
            >
              <label>
                Printer name
                <input value={printerName} onChange={(event) => setPrinterName(event.target.value)} />
              </label>
              <label>
                Printer notes
                <input value={printerNotes} onChange={(event) => setPrinterNotes(event.target.value)} placeholder="Wi-Fi name, tray, paper size" />
              </label>
              <label>
                Local print-bridge webhook
                <input value={printBridgeUrl} onChange={(event) => setPrintBridgeUrl(event.target.value)} placeholder="Optional future silent printing URL" />
              </label>
              <label>
                Curriculum folder
                <input value={curriculumFolderUrl} onChange={(event) => setCurriculumFolderUrl(event.target.value)} placeholder="Google Drive folder URL" />
              </label>
              <label>
                Rewards sheet
                <input value={rewardsSheetUrl} onChange={(event) => setRewardsSheetUrl(event.target.value)} placeholder="Google Drive rewards sheet URL" />
              </label>
              <button type="submit" className="solid-btn">
                Save studio settings
              </button>
            </form>
          ) : null}

          <div className="kid-sheet-grid">
            {studio.sheets.map((sheet) => (
              <SheetCard
                key={sheet.id}
                sheet={sheet}
                kidLabel={studio.kids.find((kid) => kid.id === sheet.kidId)?.name ?? sheet.kidId}
                kidAge={studio.kids.find((kid) => kid.id === sheet.kidId)?.age}
                onPrint={() => void openPrint(sheet.kidId)}
                pdfHref={pdfUrl(studio.today, sheet.kidId)}
              />
            ))}
          </div>

          {studio.topics?.length ? (
            <article className="rewards-card">
              <p className="kicker">Upcoming curriculum topics</p>
              {studio.topics.map((topic) => (
                <p key={topic.id}>
                  <strong>{topic.title}</strong>
                  <span className="note"> · {topic.notes}</span>
                </p>
              ))}
            </article>
          ) : null}

          <article className="rewards-card">
            <p className="kicker">Rewards & interest unlocks</p>
            <h3>{studio.rewards.interestTheme}</h3>
            <p>
              {studio.rewards.stars} stars · {studio.rewards.points} points · {studio.rewards.lessonsCompleted} lessons finished
            </p>
            <div className="star-row" aria-label={`${studio.rewards.stars} stars`}>
              {Array.from({ length: Math.max(5, studio.rewards.stars) }, (_, index) => (
                <span key={index} className={index < studio.rewards.stars ? 'on' : ''}>
                  ★
                </span>
              ))}
            </div>
            <form
              className="theme-form"
              onSubmit={(event) => {
                event.preventDefault()
                void api.saveHomeschoolRewards({ interestTheme: theme }).then(() => refresh())
              }}
            >
              <label>
                Current interest theme
                <input value={theme} onChange={(event) => setTheme(event.target.value)} />
              </label>
              <button type="submit" className="ghost-btn">
                Save theme
              </button>
            </form>
            <button type="button" className="solid-btn" onClick={() => void api.completeHomeschoolLesson().then(() => refresh())}>
              Mark Son’s 20-minute lesson done
            </button>
            <ul className="project-list">
              {studio.rewards.projects.map((project) => (
                <li key={project.id} className={project.unlocked ? 'unlocked' : ''}>
                  <strong>{project.title}</strong>
                  <span>{project.unlocked ? 'Unlocked' : `Locked · ${project.starsNeeded} stars`}</span>
                </li>
              ))}
            </ul>
            <p className="note">
              {studio.settings.curriculumFolderUrl ? (
                <a className="text-link" href={studio.settings.curriculumFolderUrl} target="_blank" rel="noreferrer">
                  Open curriculum folder
                </a>
              ) : (
                'Add the shared Google Drive curriculum folder in Home Printer Settings.'
              )}
              {' · '}
              {studio.settings.rewardsSheetUrl ? (
                <a className="text-link" href={studio.settings.rewardsSheetUrl} target="_blank" rel="noreferrer">
                  Open rewards sheet
                </a>
              ) : (
                'Add Bruce’s rewards sheet link there too.'
              )}
            </p>
          </article>
        </>
      ) : (
        <p className="lock-copy">Opening Homeschool Studio…</p>
      )}
    </section>
  )
}

function SheetCard({
  sheet,
  kidLabel,
  kidAge,
  onPrint,
  pdfHref,
}: {
  sheet: HomeschoolSheet
  kidLabel: string
  kidAge?: number
  onPrint: () => void
  pdfHref: string
}) {
  return (
    <article className="kid-sheet">
      <p className="kicker">
        {kidLabel}
        {kidAge ? ` · ${kidAge}` : ''}
      </p>
      <h3>{sheet.title}</h3>
      <p>{sheet.durationMinutes}-minute morning work</p>
      {sheet.letterOfTheDay ? <p className="letter-day">Letter of the day: {sheet.letterOfTheDay}</p> : null}
      <ul>
        {sheet.checklist.map((task) => (
          <li key={task.id}>{task.label}</li>
        ))}
      </ul>
      {sheet.bonusExercises.length ? (
        <>
          <p className="kicker">Bonus exercises</p>
          <ul>
            {sheet.bonusExercises.map((task) => (
              <li key={task.id}>{task.label}</li>
            ))}
          </ul>
        </>
      ) : (
        <p className="note">{sheet.workspacePrompt}</p>
      )}
      <div className="meal-actions">
        <button type="button" className="solid-btn" onClick={onPrint}>
          One-Tap Print
        </button>
        <a className="ghost-btn pdf-link" href={pdfHref} target="_blank" rel="noreferrer">
          Open PDF
        </a>
      </div>
    </article>
  )
}
