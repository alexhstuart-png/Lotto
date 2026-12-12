import { useState, type FormEvent } from 'react'
import { createHousehold, joinHousehold, signOut } from '../state/store'

type Mode = 'choose' | 'new' | 'join'

export function Onboarding({ email }: { email: string | undefined }) {
  const [mode, setMode] = useState<Mode>('choose')
  const [calName, setCalName] = useState('Our calendar')
  const [myName, setMyName] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!myName.trim()) {
      setError('Tell us your name so your family can see who is who')
      return
    }
    setBusy(true)
    try {
      if (mode === 'new') {
        if (!calName.trim()) throw new Error('Give the calendar a name')
        await createHousehold(calName, myName)
      } else {
        if (code.trim().length < 6) throw new Error('Enter the invite code from your partner')
        await joinHousehold(code, myName)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-card card">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">S</div>
          <div>
            <h1>Welcome to SwingCal</h1>
            <p>{email ? `Signed in as ${email}` : ''}</p>
          </div>
        </div>
        {mode === 'choose' && (
          <div className="stack">
            <p className="hint">One calendar per family. Start a new one, or join the one your partner already made.</p>
            <button type="button" className="btn btn-primary btn-block" onClick={() => setMode('new')}>
              Start a new calendar
            </button>
            <button type="button" className="btn btn-block" onClick={() => setMode('join')}>
              Join with an invite code
            </button>
            <button type="button" className="link" onClick={() => void signOut()}>
              Sign out
            </button>
          </div>
        )}
        {mode !== 'choose' && (
          <form onSubmit={submit} noValidate>
            <h2>{mode === 'new' ? 'Start a new calendar' : 'Join a calendar'}</h2>
            {mode === 'new' ? (
              <div className="field">
                <label htmlFor="calName">Calendar name</label>
                <input id="calName" className="input" maxLength={80} value={calName} onChange={(e) => setCalName(e.target.value)} />
              </div>
            ) : (
              <div className="field">
                <label htmlFor="code">Invite code</label>
                <input
                  id="code"
                  className="input"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={12}
                  placeholder="e.g. 4F9A2C7B1D"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                />
              </div>
            )}
            <div className="field">
              <label htmlFor="myName">Your name</label>
              <input id="myName" className="input" maxLength={40} autoComplete="given-name" value={myName} onChange={(e) => setMyName(e.target.value)} />
            </div>
            {error && (
              <p className="error-text" role="alert">
                {error}
              </p>
            )}
            <div className="row" style={{ marginTop: 6 }}>
              <button type="button" className="btn" onClick={() => setMode('choose')} disabled={busy}>
                Back
              </button>
              <button type="submit" className="btn btn-primary grow" disabled={busy}>
                {busy ? 'Please wait' : mode === 'new' ? 'Create calendar' : 'Join calendar'}
              </button>
            </div>
          </form>
        )}
      </div>
    </main>
  )
}
