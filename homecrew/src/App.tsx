import { useCallback, useEffect, useRef, useState } from 'react'
import { AuthScreen } from './components/AuthScreen'
import { APP_NAME } from './lib/brand'
import { BillingBanner } from './components/BillingBanner'
import { SubscribeScreen } from './components/SubscribeScreen'
import { DaySheet } from './components/DaySheet'
import { GratitudeScreen } from './components/GratitudeScreen'
import { GratitudeSheet } from './components/GratitudeSheet'
import { HeartIcon } from './components/MonthView'
import { SummaryScreen } from './components/SummaryScreen'
import { backupPromptDue, deviceTimeZone, localNow } from './lib/gratitude'
import { MonthView } from './components/MonthView'
import { Onboarding } from './components/Onboarding'
import { Settings } from './components/Settings'
import { Toasts } from './components/Toasts'
import { YearView } from './components/YearView'
import { WeekView } from './components/WeekView'
import { mondayOf } from './lib/week'
import { todayISO } from './lib/dates'
import { checkDueSummary, effectiveSettings, ensureYearLoaded, markSummarySeen, myEntryOn, myGratitudeDates, refreshHousehold, shiftTypesOf, startStore, useAppState, waitForSubscription, type DueSummaryWithEntries } from './state/store'
import { shiftCssVars } from './lib/shiftTypes'
import { showToast } from './state/toast'

type View = 'month' | 'week' | 'year' | 'settings' | 'gratitude'

export default function App() {
  const state = useAppState((s) => s)
  const [view, setView] = useState<View>('month')
  const [year, setYear] = useState(() => new Date().getFullYear())
  const [month0, setMonth0] = useState(() => new Date().getMonth())
  const [weekStart, setWeekStart] = useState(() => mondayOf(todayISO()))
  const [openDay, setOpenDay] = useState<string | null>(null)
  // Opened from a notification (/?gratitude=today): go straight to today's entry.
  const [writeDate, setWriteDate] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('gratitude') !== 'today') return null
    window.history.replaceState(null, '', '/')
    return localNow(new Date(), deviceTimeZone()).date
  })
  const [summary, setSummary] = useState<DueSummaryWithEntries | null>(null)
  const summaryChecked = useRef(false)
  const [subscribing, setSubscribing] = useState(false)
  // After "No fixed pattern" is saved in Settings: jump to this month and open paint mode.
  const [paintRequest, setPaintRequest] = useState<{ personId: string; nonce: number } | null>(null)
  function startPaintFor(personId: string) {
    const d = new Date()
    move(d.getFullYear(), d.getMonth())
    setView('month')
    setPaintRequest({ personId, nonce: Date.now() })
  }
  // Back from Stripe: /?billing=success|cancel|portal. Read once, then clean the URL.
  const [billingReturn] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search)
    const b = params.get('billing')
    if (!b) return null
    window.history.replaceState(null, '', '/')
    return b
  })
  const [confirming, setConfirming] = useState(billingReturn === 'success')
  const billingHandled = useRef(false)
  // Ticks once a minute so the backup card appears when the reminder time passes while the app is open.
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const stop = startStore()
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => {
      stop()
      window.clearInterval(timer)
    }
  }, [])

  const settings = effectiveSettings(state)
  const local = localNow(now, settings.timezone)
  const gratitudeDates = myGratitudeDates(state)
  const promptDate =
    state.household && state.settingsLoaded && backupPromptDue(local, settings.reminders_on, settings.reminder_time, gratitudeDates.has(local.date))
      ? local.date
      : null

  // Month summary or year memory on the first open that qualifies.
  useEffect(() => {
    if (!state.household || !state.settingsLoaded || summaryChecked.current) return
    summaryChecked.current = true
    checkDueSummary()
      .then((due) => {
        if (due) setSummary(due)
      })
      .catch((e: unknown) => showToast(e instanceof Error ? e.message : 'Could not load your summary'))
  }, [state.household, state.settingsLoaded])


  // The week view loads the year its Monday falls in; everything else uses the month view's year.
  const wantYear = view === 'week' ? Number(weekStart.slice(0, 4)) : year
  useEffect(() => {
    if (state.household) ensureYearLoaded(wantYear)
  }, [wantYear, state.household, state.loadedYear])

  // After Checkout the webhook can lag a few seconds: poll the household up to 20s.
  useEffect(() => {
    if (!state.household || !billingReturn || billingHandled.current) return
    billingHandled.current = true
    if (billingReturn === 'success') {
      waitForSubscription(20_000)
        .then((ok) => {
          setConfirming(false)
          showToast(ok ? `You are subscribed. Thanks for supporting ${APP_NAME}.` : 'Payment received. Your subscription will show here in a moment.', ok ? 'info' : 'error', 6000)
        })
        .catch(() => setConfirming(false))
    } else if (billingReturn === 'cancel') {
      showToast('Checkout cancelled. Nothing was charged.', 'info', 4000)
    } else if (billingReturn === 'portal') {
      void refreshHousehold()
    }
  }, [state.household, billingReturn])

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
    <div className="shell" style={shiftCssVars(shiftTypesOf(state)) as React.CSSProperties}>
      <header className="topbar">
        <h1>{state.household.name}</h1>
        <span className="sync" aria-live="polite">
          {state.loading ? 'Syncing...' : ''}
        </span>
        <button
          type="button"
          className="btn btn-ghost btn-icon hbtn"
          aria-label="Gratitude"
          aria-current={view === 'gratitude' ? 'page' : undefined}
          style={{ color: view === 'gratitude' ? 'var(--accent)' : undefined }}
          onClick={() => setView('gratitude')}
        >
          <span style={{ width: 22, height: 22, display: 'inline-block' }}>
            <HeartIcon />
          </span>
        </button>
      </header>
      <main className="main">
        {(view === 'month' || view === 'week' || view === 'settings') && <BillingBanner state={state} confirming={confirming} onSubscribe={() => setSubscribing(true)} />}
        {view === 'month' && (
          <MonthView
            state={state}
            year={year}
            month0={month0}
            onMove={move}
            onOpenDay={setOpenDay}
            gratitudeDates={gratitudeDates}
            promptDate={promptDate}
            onWriteGratitude={setWriteDate}
            paintRequest={paintRequest}
          />
        )}
        {view === 'week' && <WeekView state={state} weekStart={weekStart} onWeek={setWeekStart} onOpenDay={setOpenDay} />}
        {view === 'gratitude' && <GratitudeScreen state={state} />}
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
        {view === 'settings' && <Settings state={state} onSubscribe={() => setSubscribing(true)} onStartPaint={startPaintFor} />}
      </main>
      <nav className="tabbar" aria-label="Main">
        <button type="button" aria-current={view === 'month' ? 'page' : undefined} onClick={() => setView('month')}>
          <CalIcon />
          Month
        </button>
        <button type="button" aria-current={view === 'week' ? 'page' : undefined} onClick={() => setView('week')}>
          <WeekIcon />
          Week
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
      {subscribing && <SubscribeScreen state={state} onClose={() => setSubscribing(false)} />}
      {writeDate && <GratitudeSheet date={writeDate} existing={myEntryOn(state, writeDate)} onClose={() => setWriteDate(null)} />}
      {summary && (
        <SummaryScreen
          {...summary}
          onClose={() => {
            void markSummarySeen(summary)
            setSummary(null)
          }}
        />
      )}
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
function WeekIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4M7 15h4M13 15h4" />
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
