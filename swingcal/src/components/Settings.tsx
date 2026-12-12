import { useState, type FormEvent } from 'react'
import { describeRoster } from '../lib/roster'
import type { Person } from '../lib/types'
import { COPY, HOUSEHOLD_TYPES } from '../lib/copy'
import { pushBlockedReason, subscribeToPush, unsubscribeFromPush } from '../lib/push'
import { addPerson, effectiveSettings, householdCopy, PERSON_COLORS, registerPushSubscription, removePerson, renameHousehold, setHouseholdType, showWhosHome, signOut, unregisterPushSubscription, updatePerson, updateSettings, type AppState } from '../state/store'
import { showToast } from '../state/toast'
import { RosterEditor } from './RosterEditor'

interface Props {
  state: AppState
}

export function Settings({ state }: Props) {
  const household = state.household!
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
    const text = copy.shareText(window.location.origin, household.invite_code)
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
                    <ColorPicker person={p} />
                    <span>{p.name}</span>
                    {p.user_id && <span className="small muted">{p.user_id === state.user?.id ? '(you)' : '(signed in)'}</span>}
                  </span>
                  <div className="pactions">
                    <button type="button" className="btn btn-sm" onClick={() => setRosterFor(p.id)}>
                      {p.roster ? 'Edit roster' : 'Set roster'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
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
                        <button type="button" className="btn btn-sm btn-ghost" style={{ color: 'var(--danger)' }} onClick={() => setConfirmRemove(p.id)}>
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
          <input className="input grow" aria-label="Name of person to add" placeholder="Add a person, e.g. Kids" maxLength={40} value={newName} onChange={(e) => setNewName(e.target.value)} />
          <button type="submit" className="btn btn-primary" disabled={!newName.trim()}>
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
          <input className="input grow" aria-label="Calendar name" maxLength={80} value={calName} onChange={(e) => setCalName(e.target.value)} />
          <button type="submit" className="btn btn-primary" disabled={!calName.trim() || calName.trim() === household.name}>
            Save
          </button>
        </form>
        <div className="label" style={{ marginBottom: 6 }}>
          Who is this calendar for?
        </div>
        <div className="typepick" role="group" aria-label="Calendar type">
          {HOUSEHOLD_TYPES.map((t) => (
            <button key={t} type="button" aria-pressed={household.type === t} onClick={() => household.type !== t && void setHouseholdType(t)}>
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

      <section className="card" aria-labelledby="install-h">
        <h2 id="install-h">Install on your phone</h2>
        <p className="hint">SwingCal works like an app once it is on your home screen, and opens straight to the calendar.</p>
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

      {rosterPerson && <RosterEditor person={rosterPerson} onClose={() => setRosterFor(null)} />}
    </div>
  )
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

function ColorPicker({ person }: { person: Person }) {
  const [open, setOpen] = useState(false)
  return (
    <span style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        type="button"
        className="btn btn-ghost"
        style={{ minHeight: 28, padding: 4, borderRadius: 999 }}
        aria-label={`Change colour for ${person.name}`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="dot" style={{ '--person': person.color, width: 16, height: 16 } as React.CSSProperties} aria-hidden="true" />
      </button>
      {open && (
        <span className="swatches card" style={{ position: 'absolute', top: '100%', left: 0, zIndex: 3, marginTop: 4 }} role="group" aria-label="Colours">
          {PERSON_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className="swatch"
              style={{ background: c }}
              aria-pressed={c.toLowerCase() === person.color.toLowerCase()}
              aria-label={`Colour ${c}`}
              onClick={() => {
                void updatePerson(person.id, { color: c })
                setOpen(false)
              }}
            />
          ))}
        </span>
      )}
    </span>
  )
}
