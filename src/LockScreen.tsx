import { useState, type FormEvent } from 'react'
import { HeaderBanner } from './art'

export function LockScreen({ onUnlocked }: { onUnlocked: () => void }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!password || busy) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/unlock', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      if (!response.ok) {
        setError('That password did not unlock Mission Control.')
        return
      }
      setPassword('')
      onUnlocked()
    } catch {
      setError('Could not reach Mission Control. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="lock-screen">
      <div className="lock-card">
        <HeaderBanner className="lock-art" />
        <p className="kicker">Family board</p>
        <h1>Opsal Family Mission Control</h1>
        <p className="lock-copy">Enter the family password to open today’s decks.</p>
        <form className="lock-form" onSubmit={submit}>
          <label htmlFor="mission-password">Password</label>
          <input
            id="mission-password"
            type="password"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Family password"
          />
          <button type="submit" className="solid-btn lock-btn" disabled={busy || !password}>
            {busy ? 'Unlocking…' : 'Unlock Mission Control'}
          </button>
        </form>
        {error ? <p className="lock-error" role="alert">{error}</p> : null}
      </div>
    </div>
  )
}
