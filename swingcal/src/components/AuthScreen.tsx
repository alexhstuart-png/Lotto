import { useState, type FormEvent } from 'react'
import * as api from '../lib/api'
import { copyFor } from '../lib/copy'
import { finishRecovery } from '../state/store'

type Mode = 'signin' | 'signup' | 'forgot' | 'reset'

interface Props {
  recovery?: boolean
}

function Brand() {
  return (
    <div className="brand">
      <div className="brand-mark" aria-hidden="true">S</div>
      <div>
        <h1>SwingCal</h1>
        <p>{copyFor(null).tagline}</p>
      </div>
    </div>
  )
}

export function AuthScreen({ recovery }: Props) {
  const [mode, setMode] = useState<Mode>(recovery ? 'reset' : 'signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  const switchTo = (m: Mode) => {
    setMode(m)
    setError(null)
    setInfo(null)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setInfo(null)
    setBusy(true)
    try {
      if (mode === 'signin') {
        await api.signIn(email.trim(), password)
      } else if (mode === 'signup') {
        if (password.length < 8) throw new Error('Use at least 8 characters for your password')
        const { needsConfirm } = await api.signUp(email.trim(), password)
        if (needsConfirm) {
          setInfo('Check your email for a confirmation link, then come back and sign in.')
          setMode('signin')
        }
      } else if (mode === 'forgot') {
        await api.sendPasswordReset(email.trim())
        setInfo('If that email has an account, a reset link is on its way.')
      } else if (mode === 'reset') {
        if (password.length < 8) throw new Error('Use at least 8 characters for your password')
        if (password !== password2) throw new Error('Those passwords do not match')
        await api.updatePassword(password)
        await finishRecovery()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  const heading =
    mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create your account' : mode === 'forgot' ? 'Forgot password' : 'Set a new password'

  return (
    <main className="auth-page">
      <div className="auth-card card">
        <Brand />
        <h2>{heading}</h2>
        {info && <p className="ok-text">{info}</p>}
        <form onSubmit={submit} noValidate>
          {mode !== 'reset' && (
            <div className="field">
              <label htmlFor="email">Email</label>
              <input
                id="email"
                className="input"
                type="email"
                autoComplete="email"
                inputMode="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          )}
          {mode !== 'forgot' && (
            <div className="field">
              <label htmlFor="password">{mode === 'reset' ? 'New password' : 'Password'}</label>
              <input
                id="password"
                className="input"
                type="password"
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                required
                minLength={mode === 'signin' ? undefined : 8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          )}
          {mode === 'reset' && (
            <div className="field">
              <label htmlFor="password2">Repeat new password</label>
              <input
                id="password2"
                className="input"
                type="password"
                autoComplete="new-password"
                required
                value={password2}
                onChange={(e) => setPassword2(e.target.value)}
              />
            </div>
          )}
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy
              ? 'Please wait'
              : mode === 'signin'
                ? 'Sign in'
                : mode === 'signup'
                  ? 'Create account'
                  : mode === 'forgot'
                    ? 'Send reset link'
                    : 'Save password'}
          </button>
        </form>
        <div className="auth-links">
          {mode === 'signin' && (
            <>
              <button type="button" className="link" onClick={() => switchTo('signup')}>
                Create an account
              </button>
              <button type="button" className="link" onClick={() => switchTo('forgot')}>
                Forgot password?
              </button>
            </>
          )}
          {(mode === 'signup' || mode === 'forgot') && (
            <button type="button" className="link" onClick={() => switchTo('signin')}>
              Back to sign in
            </button>
          )}
        </div>
      </div>
    </main>
  )
}
