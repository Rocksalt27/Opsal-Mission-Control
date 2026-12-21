import { useCallback, useEffect, useState } from 'react'
import App from './App.tsx'
import { api, type PersonId } from './api'
import { HeaderBanner } from './art'
import { LockScreen } from './LockScreen'
import './index.css'

export default function Gate() {
  const [ready, setReady] = useState(false)
  const [unlocked, setUnlocked] = useState(false)
  const [person, setPerson] = useState<PersonId | null>(null)
  const [forbidden, setForbidden] = useState(false)
  const [allowDevSwitcher, setAllowDevSwitcher] = useState(false)

  const loadSession = useCallback(async () => {
    try {
      const session = await api.session()
      setUnlocked(Boolean(session.unlocked))
      setPerson(session.person)
      setForbidden(Boolean(session.forbidden))
      setAllowDevSwitcher(Boolean(session.allowDevSwitcher))
      setReady(true)
    } catch {
      setUnlocked(false)
      setPerson(null)
      setForbidden(false)
      setAllowDevSwitcher(false)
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

  if (forbidden) {
    return (
      <div className="lock-screen">
        <div className="lock-card">
          <p className="kicker">Family board</p>
          <h1>Opsal Family</h1>
          <p className="lock-copy">This signed-in account is not Bruce or Summer.</p>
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
