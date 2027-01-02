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
      const contentType = response.headers.get('content-type') || ''
      const payload = contentType.includes('application/json')
        ? ((await response.json().catch(() => ({}))) as { error?: string })
        : null
      if (!payload) {
        setError(`Unlock failed: the server returned ${response.status} instead of a login response.`)
        return
      }
      if (response.status === 401) {
        setError('That password did not unlock the family board.')
        return
      }
      if (response.status === 503) {
        setError('The family password is not configured on this server yet.')
        return
      }
      if (!response.ok) {
        setError(`Unlock failed (${response.status}${payload.error ? `: ${payload.error}` : ''}). This is not a wrong-password error.`)
        return
      }
      setPassword('')
      onUnlocked()
    } catch {
      setError('Could not reach the family board. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="lock-screen">
      <div className="lock-card">
        <HeaderBanner className="lock-art" />
        <p className="kicker">Family board</p>
        <h1>Opsal Family</h1>
        <p className="lock-copy">Enter the family password, then pick Bruce or Summer.</p>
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
            {busy ? 'Unlocking…' : 'Unlock the family board'}
          </button>
        </form>
        {error ? <p className="lock-error" role="alert">{error}</p> : null}
      </div>
    </div>
  )
}
