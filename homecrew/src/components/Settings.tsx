import { useState, type FormEvent } from 'react'
import { describeRoster, isManualRoster, type Shift } from '../lib/roster'
import { ALWAYS_ON, DEFAULT_SHIFT_TYPES, MAX_SHIFT_LABEL, SHIFT_COLORS, SHIFT_ORDER, type ShiftType } from '../lib/shiftTypes'
import { ShiftTag } from './ShiftTag'
import { applyTheme, readTheme, saveTheme, THEMES, type Theme } from '../lib/theme'
import type { Person } from '../lib/types'
import { COPY, HOUSEHOLD_TYPES } from '../lib/copy'
import { pushBlockedReason, subscribeToPush, unsubscribeFromPush } from '../lib/push'
import { LOCKED_MESSAGE } from '../lib/billing'
import { APP_BYLINE, APP_FULL_NAME, APP_NAME } from '../lib/brand'
import { access, addPerson, billingOwnerPerson, canWrite, effectiveSettings, householdCopy, isBillingOwner, openBillingPortal, PERSON_COLORS, registerPushSubscription, removePerson, renameHousehold, setHouseholdType, setShiftTypes, shiftTypesOf, showWhosHome, signOut, unregisterPushSubscription, updatePerson, updateSettings, type AppState } from '../state/store'
import { showToast } from '../state/toast'
import { siteOrigin } from '../lib/supabase'
import { RosterEditor } from './RosterEditor'

interface Props {
  state: AppState
  onSubscribe: () => void
  /** open paint mode for a person who just chose "No fixed pattern" */
  onStartPaint: (personId: string) => void
}

export function Settings({ state, onSubscribe, onStartPaint }: Props) {
  const household = state.household!
  const locked = !canWrite(state)
  const lockTitle = locked ? LOCKED_MESSAGE : undefined
  const [rosterFor, setRosterFor] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [calName, setCalName] = useState(household.name)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameText, setRenameText] = useState('')
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null)
  const rosterPerson = rosterFor ? state.people.find((p) => p.id === rosterFor) : undefined
  const copy = householdCopy(state)

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!newName.trim()) return
    const ok = await addPerson(newName.trim().slice(0, 40))
    if (ok) setNewName('')
  }

  async function saveCalName(e: FormEvent) {
    e.preventDefault()
    if (!calName.trim() || calName.trim() === household.name) return
    await renameHousehold(calName.trim().slice(0, 80))
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(household.invite_code)
      showToast('Invite code copied', 'info', 2000)
    } catch {
      showToast('Could not copy. Long press the code to select it.', 'error')
    }
  }

  async function share() {
    const text = copy.shareText(siteOrigin(), household.invite_code)
    if (navigator.share) {
      try {
        await navigator.share({ text })
      } catch {
        /* user cancelled */
      }
    } else {
      await copyCode()
    }
  }

  return (
    <div>
      <section className="card" aria-labelledby="people-h">
        <h2 id="people-h">People</h2>
        <p className="hint">{copy.peopleHint}</p>
        {locked && (
          <p className="hint locked-hint" role="status">
            Read only. {LOCKED_MESSAGE}.
          </p>
        )}
        <ul className="people">
          {state.people.map((p) => (
            <li key={p.id}>
              {renaming === p.id ? (
                <form
                  className="row grow"
                  onSubmit={async (e) => {
                    e.preventDefault()
                    if (renameText.trim()) await updatePerson(p.id, { name: renameText.trim().slice(0, 40) })
                    setRenaming(null)
                  }}
                >
                  <input className="input" aria-label={`New name for ${p.name}`} maxLength={40} value={renameText} onChange={(e) => setRenameText(e.target.value)} autoFocus />
                  <button type="submit" className="btn btn-primary btn-sm">
                    Save
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => setRenaming(null)}>
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <span className="pname">
                    <ColorPicker person={p} locked={locked} />
                    <span>{p.name}</span>
                    {p.user_id && <span className="small muted">{p.user_id === state.user?.id ? '(you)' : '(signed in)'}</span>}
                  </span>
                  <div className="pactions">
                    <button type="button" className="btn btn-sm" onClick={() => setRosterFor(p.id)} disabled={locked} title={lockTitle}>
                      {p.roster ? (isManualRoster(p.roster) ? 'Work type' : 'Edit roster') : 'Set roster'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      disabled={locked}
                      title={lockTitle}
                      onClick={() => {
                        setRenaming(p.id)
                        setRenameText(p.name)
                      }}
                    >
                      Rename
                    </button>
                    {!p.user_id &&
                      (confirmRemove === p.id ? (
                        <>
                          <button type="button" className="btn btn-sm btn-danger" onClick={() => void removePerson(p.id).then(() => setConfirmRemove(null))}>
                            Confirm remove
                          </button>
                          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirmRemove(null)}>
                            Keep
                          </button>
                        </>
                      ) : (
                        <button type="button" className="btn btn-sm btn-ghost" style={{ color: 'var(--danger)' }} onClick={() => setConfirmRemove(p.id)} disabled={locked} title={lockTitle}>
                          Remove
                        </button>
                      ))}
                  </div>
                  <span className="roster-sum">{p.roster ? describeRoster(p.roster) : 'No roster'}</span>
                </>
              )}
            </li>
          ))}
        </ul>
        <form className="row" onSubmit={add} style={{ marginTop: 10 }}>
          <input className="input grow" aria-label="Name of person to add" placeholder={locked ? LOCKED_MESSAGE : 'Add a person, e.g. Kids'} maxLength={40} value={newName} onChange={(e) => setNewName(e.target.value)} disabled={locked} title={lockTitle} />
          <button type="submit" className="btn btn-primary" disabled={locked || !newName.trim()} title={lockTitle}>
            Add
          </button>
        </form>
      </section>

      <GratitudeSettings state={state} />

      <section className="card" aria-labelledby="invite-h">
        <h2 id="invite-h">{copy.inviteHeading}</h2>
        <p className="hint">{copy.inviteHint}</p>
        <div className="invite">
          <div className="code" aria-label="Invite code">
            {household.invite_code}
          </div>
          <button type="button" className="btn" onClick={() => void copyCode()}>
            Copy
          </button>
          <button type="button" className="btn" onClick={() => void share()}>
            Share
          </button>
        </div>
      </section>

      <section className="card" aria-labelledby="calname-h">
        <h2 id="calname-h">Calendar</h2>
        <form className="row" onSubmit={saveCalName} style={{ marginBottom: 12 }}>
          <input className="input grow" aria-label="Calendar name" maxLength={80} value={calName} onChange={(e) => setCalName(e.target.value)} disabled={locked} title={lockTitle} />
          <button type="submit" className="btn btn-primary" disabled={locked || !calName.trim() || calName.trim() === household.name} title={lockTitle}>
            Save
          </button>
        </form>
        <div className="label" style={{ marginBottom: 6 }}>
          Who is this calendar for?
        </div>
        <div className="typepick" role="group" aria-label="Calendar type">
          {HOUSEHOLD_TYPES.map((t) => (
            <button key={t} type="button" aria-pressed={household.type === t} disabled={locked} title={lockTitle} onClick={() => household.type !== t && void setHouseholdType(t)}>
              {COPY[t].typeLabel}
              <span>{COPY[t].typeHint}</span>
            </button>
          ))}
        </div>
        <div className="switch">
          <label htmlFor="rostercd">
            My roster countdown
            <span className="small muted">"Days off in N days" and "Back to work in N days" at the top of the calendar, when you have a roster</span>
          </label>
          <input id="rostercd" type="checkbox" className="toggle" role="switch" checked={effectiveSettings(state).show_roster_countdown} onChange={(e) => void updateSettings({ show_roster_countdown: e.target.checked })} />
        </div>
        <div className="switch">
          <label htmlFor="whoshome">
            {copy.whosHomeLabel} strip
            <span className="small muted">{copy.whosHomeHint}</span>
          </label>
          <input id="whoshome" type="checkbox" className="toggle" role="switch" checked={showWhosHome(state)} onChange={(e) => void updateSettings({ show_whos_home: e.target.checked })} />
        </div>
      </section>

      <AppearanceSettings />

      <ShiftTypeSettings state={state} locked={locked} />

      <SubscriptionSettings state={state} onSubscribe={onSubscribe} />

      <section className="card" aria-labelledby="install-h">
        <h2 id="install-h">Install on your phone</h2>
        <p className="hint">{APP_NAME} works like an app once it is on your home screen, and opens straight to the calendar.</p>
        <strong className="small">iPhone and iPad (Safari)</strong>
        <ol className="steps">
          <li>Tap the Share button at the bottom of Safari.</li>
          <li>Scroll down and tap "Add to Home Screen".</li>
          <li>Tap "Add".</li>
        </ol>
        <strong className="small" style={{ display: 'block', marginTop: 10 }}>
          Android (Chrome)
        </strong>
        <ol className="steps">
          <li>Tap the three dot menu at the top right.</li>
          <li>Tap "Install app" or "Add to Home screen".</li>
        </ol>
        <strong className="small" style={{ display: 'block', marginTop: 10 }}>
          Computer
        </strong>
        <ol className="steps">
          <li>In Chrome or Edge, click the install icon at the right of the address bar.</li>
        </ol>
      </section>

      <section className="card" aria-labelledby="account-h">
        <h2 id="account-h">Account</h2>
        <p className="hint">{state.user?.email}</p>
        <button type="button" className="btn btn-block" onClick={() => void signOut()}>
          Sign out
        </button>
      </section>

      <footer className="app-footer">
        <strong>{APP_FULL_NAME}</strong> {APP_BYLINE}
      </footer>

      {rosterPerson && <RosterEditor person={rosterPerson} onClose={() => setRosterFor(null)} onManualSaved={onStartPaint} />}
    </div>
  )
}

function SubscriptionSettings({ state, onSubscribe }: { state: AppState; onSubscribe: () => void }) {
  const household = state.household!
  const a = access(state)
  const owner = isBillingOwner(state)
  const payer = billingOwnerPerson(state)
  const [opening, setOpening] = useState(false)
  const status = household.subscription_status
  const renews = household.current_period_end ? formatDate(household.current_period_end) : null
  const payerLine = owner ? 'You' : payer ? payer.name : household.billing_owner ? 'A member who is no longer in this calendar' : 'Nobody yet'
  const askLine = payer ? `Ask ${payer.name} to manage the subscription.` : 'Only the person who pays can manage the subscription.'

  const complimentary = status === 'complimentary'
  const statusLine =
    a.kind === 'trial'
      ? `Free trial, ${a.daysLeft} ${a.daysLeft === 1 ? 'day' : 'days'} left`
      : a.kind === 'active'
        ? complimentary
          ? 'Included. This calendar never needs a subscription.'
          : status === 'trialing'
            ? 'Subscribed, in the Stripe trial period'
            : 'Subscribed'
        : a.kind === 'grace'
          ? 'Payment failed, update your card'
          : status === 'past_due'
            ? 'Payment failed, update your card. Read only.'
            : status
              ? 'Subscription ended. Read only.'
              : 'Free trial ended. Read only.'

  async function manage() {
    setOpening(true)
    const ok = await openBillingPortal()
    if (!ok) setOpening(false)
  }

  const hasSubscription = !!household.stripe_subscription_id
  return (
    <section className="card" aria-labelledby="sub-settings-h">
      <h2 id="sub-settings-h">Subscription</h2>
      <dl className="sub-status">
        <dt>Status</dt>
        <dd>{statusLine}</dd>
        {a.kind === 'trial' && (
          <>
            <dt>Trial ends</dt>
            <dd>{formatDate(household.trial_ends_at)}</dd>
          </>
        )}
        {renews && (a.kind === 'active' || a.kind === 'grace') && (
          <>
            <dt>{a.kind === 'grace' ? 'Was due' : 'Renews'}</dt>
            <dd>{renews}</dd>
          </>
        )}
        {hasSubscription && (
          <>
            <dt>Paid by</dt>
            <dd>{payerLine}</dd>
          </>
        )}
      </dl>
      {(a.kind === 'grace' || (a.kind === 'locked' && status === 'past_due')) && (
        <p className="hint locked-hint">
          {owner ? 'Your last payment did not go through. Update your card to keep the calendar open.' : askLine}
        </p>
      )}
      {complimentary ? null : <p className="hint">One subscription covers everyone in your household.</p>}
      {complimentary ? null : hasSubscription ? (
        owner ? (
          <button type="button" className="btn btn-block" onClick={() => void manage()} disabled={opening}>
            {opening ? 'Opening...' : 'Manage subscription'}
          </button>
        ) : (
          <p className="hint">{askLine}</p>
        )
      ) : (
        <button type="button" className="btn btn-primary btn-block" onClick={onSubscribe}>
          Subscribe
        </button>
      )}
    </section>
  )
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
}

function GratitudeSettings({ state }: { state: AppState }) {
  const s = effectiveSettings(state)
  const copy = householdCopy(state)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [time, setTime] = useState(s.reminder_time)
  const blocked = pushBlockedReason()

  async function toggleReminders(on: boolean) {
    setMessage(null)
    setBusy(true)
    try {
      if (on) {
        const keys = await subscribeToPush(import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '')
        await registerPushSubscription(keys.endpoint, keys.p256dh, keys.auth)
        await updateSettings({ reminders_on: true })
        setMessage(`Reminders are on. You will get a nudge at ${formatReminder(s.reminder_time)} if you have not written yet.`)
      } else {
        const endpoint = await unsubscribeFromPush()
        if (endpoint) await unregisterPushSubscription(endpoint)
        await updateSettings({ reminders_on: false })
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not change reminders')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card" aria-labelledby="grat-settings-h">
      <h2 id="grat-settings-h">Gratitude</h2>
      <p className="hint">{copy.gratitudeIntro}</p>
      {blocked && !s.reminders_on && <p className="hint">{blocked}</p>}
      <div className="switch">
        <label htmlFor="rem-on">
          Daily reminder
          <span className="small muted">A notification on this device</span>
        </label>
        <input id="rem-on" type="checkbox" className="toggle" role="switch" checked={s.reminders_on} disabled={busy} onChange={(e) => void toggleReminders(e.target.checked)} />
      </div>
      <div className="switch">
        <label htmlFor="rem-time">
          Reminder time
          <span className="small muted">In your local time ({s.timezone})</span>
        </label>
        <input
          id="rem-time"
          type="time"
          className="input"
          style={{ width: 'auto' }}
          value={time}
          onChange={(e) => setTime(e.target.value)}
          onBlur={() => {
            if (/^\d{2}:\d{2}$/.test(time) && time !== s.reminder_time) void updateSettings({ reminder_time: time })
          }}
        />
      </div>
      <div className="switch">
        <label htmlFor="share-g">
          {copy.gratitudeShareLabel}
          <span className="small muted">{copy.gratitudeShareHint}</span>
        </label>
        <input id="share-g" type="checkbox" className="toggle" role="switch" checked={s.share_gratitude} onChange={(e) => void updateSettings({ share_gratitude: e.target.checked })} />
      </div>
      {message && (
        <p className={message.startsWith('Reminders are on') ? 'ok-text' : 'error-text'} role="status">
          {message}
        </p>
      )}
    </section>
  )
}

function formatReminder(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  const mer = h >= 12 ? 'pm' : 'am'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return m === 0 ? `${h12}${mer}` : `${h12}:${String(m).padStart(2, '0')}${mer}`
}

function ColorPicker({ person, locked }: { person: Person; locked: boolean }) {
  return <SwatchPicker value={person.color} colors={PERSON_COLORS} label={`Change colour for ${person.name}`} locked={locked} onPick={(c) => void updatePerson(person.id, { color: c })} />
}

/** A dot that opens a row of swatches, plus "Other" for any colour. */
function SwatchPicker({ value, colors, label, locked, onPick }: { value: string; colors: string[]; label: string; locked: boolean; onPick: (hex: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <span style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        type="button"
        className="btn btn-ghost"
        style={{ minHeight: 28, padding: 4, borderRadius: 999 }}
        aria-label={label}
        aria-expanded={open}
        disabled={locked}
        title={locked ? LOCKED_MESSAGE : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="dot" style={{ '--person': value, width: 16, height: 16 } as React.CSSProperties} aria-hidden="true" />
      </button>
      {open && (
        <span className="swatches card" style={{ position: 'absolute', top: '100%', left: 0, zIndex: 3, marginTop: 4 }} role="group" aria-label="Colours">
          {colors.map((c) => (
            <button
              key={c}
              type="button"
              className="swatch"
              style={{ background: c }}
              aria-pressed={c.toLowerCase() === value.toLowerCase()}
              aria-label={`Colour ${c}`}
              onClick={() => {
                onPick(c)
                setOpen(false)
              }}
            />
          ))}
          <label className="swatch custom" title="Other colour">
            <span className="visually-hidden">Other colour</span>
            <input type="color" value={value} onChange={(e) => onPick(e.target.value)} />
          </label>
        </span>
      )}
    </span>
  )
}

/** Rename, recolour or switch off the household's shift types. */
function AppearanceSettings() {
  const [theme, setTheme] = useState<Theme>(() => readTheme())
  const choose = (t: Theme) => {
    setTheme(t)
    saveTheme(t)
    applyTheme(t)
  }
  return (
    <section className="card" aria-labelledby="appearance-h">
      <h2 id="appearance-h">Appearance</h2>
      <p className="hint">Light is the default on every phone. Choose Dark, or let it follow the phone's own setting.</p>
      <div className="seg" role="group" aria-label="Appearance">
        {THEMES.map((t) => (
          <button key={t.value} type="button" aria-pressed={theme === t.value} onClick={() => choose(t.value)}>
            {t.label}
          </button>
        ))}
      </div>
    </section>
  )
}

function ShiftTypeSettings({ state, locked }: { state: AppState; locked: boolean }) {
  const types = shiftTypesOf(state)
  const [drafts, setDrafts] = useState<Partial<Record<Shift, string>>>({})
  const lockTitle = locked ? LOCKED_MESSAGE : undefined

  function save(s: Shift, patch: Partial<ShiftType>) {
    void setShiftTypes({ ...types, [s]: { ...types[s], ...patch } })
  }
  function commitLabel(s: Shift) {
    const draft = drafts[s]
    setDrafts((d) => ({ ...d, [s]: undefined }))
    if (draft === undefined) return
    const next = draft.trim().slice(0, MAX_SHIFT_LABEL)
    if (next && next !== types[s].label) save(s, { label: next })
  }

  return (
    <section className="card" aria-labelledby="shifttypes-h">
      <h2 id="shifttypes-h">Shift types</h2>
      <p className="hint">Rename them, pick a colour, or switch off the ones you will not use. Day, Night and Off stay on because rosters use them.</p>
      <ul className="shifttypes">
        {SHIFT_ORDER.map((s) => (
          <li key={s} className={types[s].enabled ? '' : 'off'}>
            <ShiftTag shift={s} large />
            <input
              className="input"
              aria-label={`Name for ${DEFAULT_SHIFT_TYPES[s].label}`}
              maxLength={MAX_SHIFT_LABEL}
              value={drafts[s] ?? types[s].label}
              disabled={locked}
              title={lockTitle}
              onChange={(e) => setDrafts((d) => ({ ...d, [s]: e.target.value }))}
              onBlur={() => commitLabel(s)}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
            <SwatchPicker value={types[s].color} colors={SHIFT_COLORS} label={`Colour for ${types[s].label}`} locked={locked} onPick={(c) => save(s, { color: c })} />
            {!ALWAYS_ON.includes(s) && (
              <input
                type="checkbox"
                className="toggle"
                role="switch"
                aria-label={`Show ${types[s].label}`}
                checked={types[s].enabled}
                disabled={locked}
                title={lockTitle}
                onChange={(e) => save(s, { enabled: e.target.checked })}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
