import { useCallback, useEffect, useState } from 'react'
import App from './App.tsx'
import { api, readSession, type PersonId } from './api'
import { HeaderBanner } from './art'
import { LockScreen } from './LockScreen'
import './index.css'

export default function Gate() {
  const [ready, setReady] = useState(false)
  const [unlocked, setUnlocked] = useState(false)
  const [person, setPerson] = useState<PersonId | null>(null)
  const [allowDevSwitcher, setAllowDevSwitcher] = useState(false)
  const [production, setProduction] = useState(false)
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null)
  const [identityReason, setIdentityReason] = useState<string | null>(null)
  const [sessionError, setSessionError] = useState('')

  const loadSession = useCallback(async () => {
    try {
      const session = await readSession()
      setUnlocked(Boolean(session.unlocked))
      setPerson(session.person)
      setAllowDevSwitcher(Boolean(session.allowDevSwitcher))
      setProduction(Boolean(session.production))
      setSignedInEmail(session.signedInEmail ?? null)
      setIdentityReason(session.identityReason ?? null)
      setSessionError('')
      setReady(true)
    } catch (error) {
      setUnlocked(false)
      setPerson(null)
      setAllowDevSwitcher(false)
      setProduction(true)
      setSignedInEmail(null)
      setIdentityReason(null)
      setSessionError(error instanceof Error ? error.message : 'Session check failed')
      setReady(true)
    }
  }, [])

  useEffect(() => {
    void loadSession()
  }, [loadSession])

  async function lock() {
    await api.lock()
    setUnlocked(false)
    setPerson(null)
  }

  if (!ready) {
    return (
      <div className="lock-screen">
        <div className="lock-card">
          <p className="kicker">Family board</p>
          <h1>Opsal Family</h1>
          <p className="lock-copy">Checking the lock…</p>
        </div>
      </div>
    )
  }

  if (sessionError) {
    return (
      <div className="lock-screen">
        <div className="lock-card">
          <p className="kicker">Family board</p>
          <h1>Opsal Family</h1>
          <p className="lock-copy">{sessionError}</p>
        </div>
      </div>
    )
  }
  if (production && !person) {
    return (
      <div className="lock-screen">
        <div className="lock-card">
          <p className="kicker">Family board</p>
          <h1>Opsal Family</h1>
          <p className="lock-copy">
            Detected signed-in email: {signedInEmail || 'not signed in'}
            {identityReason ? ` (${identityReason})` : ''}
          </p>
        </div>
      </div>
    )
  }
  if (!unlocked) return <LockScreen onUnlocked={() => void loadSession()} />
  if (!person && allowDevSwitcher) {
    return (
      <div className="lock-screen">
        <div className="lock-card">
          <HeaderBanner className="lock-art" />
          <p className="kicker">Who is using the board?</p>
          <h1>Bruce or Summer</h1>
          <p className="lock-copy">Both of you are full admins. Every change is signed with your name.</p>
          <div className="identity-pick">
            <button
              type="button"
              className="solid-btn"
              onClick={() => {
                void api.identity('bruce').then(() => loadSession())
              }}
            >
              I am Bruce
            </button>
            <button
              type="button"
              className="solid-btn summer-btn"
              onClick={() => {
                void api.identity('summer').then(() => loadSession())
              }}
            >
              I am Summer
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!person) {
    return (
      <div className="lock-screen">
        <div className="lock-card">
          <p className="kicker">Family board</p>
          <h1>Opsal Family</h1>
          <p className="lock-copy">Sign in with the Bruce or Summer account to open the board.</p>
        </div>
      </div>
    )
  }
  return <App person={person} onLock={() => void lock()} onSwitch={() => (allowDevSwitcher ? setPerson(null) : undefined)} />
}
