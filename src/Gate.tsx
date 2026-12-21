import { useCallback, useEffect, useState } from 'react'
import App from './App.tsx'
import type { BoardPayload } from './board'
import { LockScreen } from './LockScreen'
import './index.css'

export default function Gate() {
  const [ready, setReady] = useState(false)
  const [board, setBoard] = useState<BoardPayload | null>(null)

  const loadBoard = useCallback(async () => {
    try {
      const session = await fetch('/api/session', { credentials: 'include', cache: 'no-store' })
      if (!session.ok) {
        setBoard(null)
        setReady(true)
        return
      }
      const status = (await session.json()) as { unlocked?: boolean }
      if (!status.unlocked) {
        setBoard(null)
        setReady(true)
        return
      }
      const response = await fetch('/api/board', { credentials: 'include', cache: 'no-store' })
      if (!response.ok) {
        setBoard(null)
        setReady(true)
        return
      }
      setBoard((await response.json()) as BoardPayload)
      setReady(true)
    } catch {
      setBoard(null)
      setReady(true)
    }
  }, [])

  useEffect(() => {
    void loadBoard()
  }, [loadBoard])

  async function lock() {
    await fetch('/api/lock', { method: 'POST', credentials: 'include', cache: 'no-store' })
    setBoard(null)
  }

  if (!ready) {
    return (
      <div className="lock-screen">
        <div className="lock-card">
          <p className="kicker">Family board</p>
          <h1>Opsal Family Mission Control</h1>
          <p className="lock-copy">Checking the lock…</p>
        </div>
      </div>
    )
  }

  if (!board) return <LockScreen onUnlocked={() => void loadBoard()} />
  return <App board={board} onLock={() => void lock()} />
}
