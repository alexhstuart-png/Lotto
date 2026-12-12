import { useCallback, useEffect, useState } from 'react'
import { AuthScreen } from './components/AuthScreen'
import { DaySheet } from './components/DaySheet'
import { MonthView } from './components/MonthView'
import { Onboarding } from './components/Onboarding'
import { Settings } from './components/Settings'
import { Toasts } from './components/Toasts'
import { YearView } from './components/YearView'
import { ensureYearLoaded, startStore, useAppState } from './state/store'

type View = 'month' | 'year' | 'settings'

export default function App() {
  const state = useAppState((s) => s)
  const [view, setView] = useState<View>('month')
  const [year, setYear] = useState(() => new Date().getFullYear())
  const [month0, setMonth0] = useState(() => new Date().getMonth())
  const [openDay, setOpenDay] = useState<string | null>(null)

  useEffect(() => startStore(), [])

  useEffect(() => {
    if (state.household) ensureYearLoaded(year)
  }, [year, state.household, state.loadedYear])

  function move(y: number, m: number) {
    setYear(y)
    setMonth0(m)
  }

  const closeDay = useCallback(() => setOpenDay(null), [])

  if (state.authStatus === 'loading') {
    return (
      <>
        <div className="loading-page">Loading...</div>
        <Toasts />
      </>
    )
  }
  if (state.authStatus === 'recovery') {
    return (
      <>
        <AuthScreen recovery />
        <Toasts />
      </>
    )
  }
  if (state.authStatus === 'signedOut') {
    return (
      <>
        <AuthScreen />
        <Toasts />
      </>
    )
  }
  if (state.household === undefined) {
    return (
      <>
        <div className="loading-page">Loading your calendar...</div>
        <Toasts />
      </>
    )
  }
  if (state.household === null) {
    return (
      <>
        <Onboarding email={state.user?.email} />
        <Toasts />
      </>
    )
  }

  return (
    <div className="shell">
      <header className="topbar">
        <h1>{state.household.name}</h1>
        <span className="sync" aria-live="polite">
          {state.loading ? 'Syncing...' : ''}
        </span>
      </header>
      <main className="main">
        {view === 'month' && <MonthView state={state} year={year} month0={month0} onMove={move} onOpenDay={setOpenDay} />}
        {view === 'year' && (
          <YearView
            state={state}
            year={year}
            onYear={setYear}
            onOpenMonth={(y, m) => {
              move(y, m)
              setView('month')
            }}
          />
        )}
        {view === 'settings' && <Settings state={state} />}
      </main>
      <nav className="tabbar" aria-label="Main">
        <button type="button" aria-current={view === 'month' ? 'page' : undefined} onClick={() => setView('month')}>
          <CalIcon />
          Month
        </button>
        <button type="button" aria-current={view === 'year' ? 'page' : undefined} onClick={() => setView('year')}>
          <YearIcon />
          Year
        </button>
        <button type="button" aria-current={view === 'settings' ? 'page' : undefined} onClick={() => setView('settings')}>
          <GearIcon />
          Settings
        </button>
      </nav>
      {openDay && <DaySheet state={state} iso={openDay} onClose={closeDay} />}
      <Toasts />
    </div>
  )
}

function CalIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  )
}
function YearIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="3" width="8" height="8" rx="1.5" />
      <rect x="13" y="3" width="8" height="8" rx="1.5" />
      <rect x="3" y="13" width="8" height="8" rx="1.5" />
      <rect x="13" y="13" width="8" height="8" rx="1.5" />
    </svg>
  )
}
function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  )
}
