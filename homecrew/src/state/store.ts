/**
 * One store for everything the signed in household sees. Plain
 * useSyncExternalStore, no library. Writes are optimistic: the local state
 * changes first, the request runs, and on failure we toast and refetch.
 */
import type { RealtimeChannel, Session, User } from '@supabase/supabase-js'
import { useSyncExternalStore } from 'react'
import * as api from '../lib/api'
import { accessState, isLockedError, LOCKED_MESSAGE, type AccessState } from '../lib/billing'
import { copyFor, whosHomeDefault, type Copy, type HouseholdType } from '../lib/copy'
import { loadRangeForYear, todayISO, ymOf } from '../lib/dates'
import { deviceTimeZone, localNow, whichSummaryIsDue, type DueSummary, type GratitudeEntry } from '../lib/gratitude'
import type { ShiftChange } from '../lib/paint'
import { overrideKey, type Roster, type Shift } from '../lib/roster'
import { compactShiftTypes, normaliseShiftTypes, type ShiftTypes } from '../lib/shiftTypes'
import { supabase } from '../lib/supabase'
import type { CalEvent, EventInput, Household, Person, UserSettings, UserSettingsPatch } from '../lib/types'
import { showToast } from './toast'

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn' | 'recovery'

export interface AppState {
  authStatus: AuthStatus
  user: User | null
  /** undefined = not loaded yet, null = signed in but no household */
  household: Household | null | undefined
  people: Person[]
  events: CalEvent[]
  /** iso -> note */
  dayNotes: Readonly<Record<string, string>>
  /** overrideKey(personId, iso) -> shift */
  overrides: Readonly<Record<string, Shift>>
  /** ym -> note */
  monthNotes: Readonly<Record<string, string>>
  loadedYear: number | null
  loading: boolean
  /** my entries plus shared partner entries for the loaded range */
  gratitude: GratitudeEntry[]
  /** null until loaded, or when the user has never saved settings */
  settings: UserSettings | null
  settingsLoaded: boolean
  /** bumped whenever a refetch completes, for "saved elsewhere" hints */
  version: number
  /** paint mode running totals and undo depth */
  paint: PaintStats
}

export interface PaintStats {
  added: number
  cleared: number
  undoDepth: number
}

const initial: AppState = {
  authStatus: 'loading',
  user: null,
  household: undefined,
  people: [],
  events: [],
  dayNotes: {},
  overrides: {},
  monthNotes: {},
  loadedYear: null,
  loading: false,
  gratitude: [],
  settings: null,
  settingsLoaded: false,
  version: 0,
  paint: { added: 0, cleared: 0, undoDepth: 0 },
}

let state: AppState = initial
const listeners = new Set<() => void>()
const clientId = crypto.randomUUID()
let channel: RealtimeChannel | null = null
let refetchTimer: number | null = null
let started = false

function set(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  const p = typeof patch === 'function' ? patch(state) : patch
  state = { ...state, ...p }
  for (const l of listeners) l()
}

export function getState(): AppState {
  return state
}

export function useAppState<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => selector(state),
    () => selector(state),
  )
}

// ---------------------------------------------------------------------------
// Auth lifecycle
// ---------------------------------------------------------------------------

function isRecoveryUrl(): boolean {
  return window.location.pathname === '/reset'
}

async function onSession(session: Session | null, recovery = false) {
  if (!session) {
    await teardownHousehold()
    set({ authStatus: 'signedOut', user: null, household: undefined })
    return
  }
  if (recovery || (isRecoveryUrl() && state.authStatus !== 'signedIn')) {
    set({ authStatus: 'recovery', user: session.user })
    return
  }
  const wasSignedIn = state.authStatus === 'signedIn' && state.user?.id === session.user.id
  set({ authStatus: 'signedIn', user: session.user })
  if (!wasSignedIn) await loadHousehold()
}

/** Call once from the app root. */
export function startStore(): () => void {
  if (started) return () => {}
  started = true
  supabase.auth.getSession().then(({ data }) => onSession(data.session))
  const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      void onSession(session, true)
    } else if (event === 'SIGNED_OUT') {
      void onSession(null)
    } else if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'USER_UPDATED') {
      void onSession(session)
    } else if (event === 'TOKEN_REFRESHED' && session) {
      set({ user: session.user })
    }
  })
  const onVisible = () => {
    if (document.visibilityState === 'visible' && state.household) scheduleRefetch(0)
  }
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('online', onVisible)
  return () => {
    sub.subscription.unsubscribe()
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('online', onVisible)
    started = false
  }
}

/** After the user sets a new password from a reset link, continue into the app. */
export async function finishRecovery(): Promise<void> {
  if (isRecoveryUrl()) window.history.replaceState(null, '', '/')
  const { data } = await supabase.auth.getSession()
  set({ authStatus: 'loading' })
  await onSession(data.session)
}

// ---------------------------------------------------------------------------
// Household loading and live sync
// ---------------------------------------------------------------------------

async function teardownHousehold() {
  if (channel) {
    const c = channel
    channel = null
    await api.closeSyncChannel(c)
  }
  if (refetchTimer) {
    window.clearTimeout(refetchTimer)
    refetchTimer = null
  }
}

export async function loadHousehold(): Promise<void> {
  set({ loading: true })
  try {
    const household = await api.fetchHousehold()
    if (!household) {
      await teardownHousehold()
      set({ household: null, people: [], events: [], dayNotes: {}, overrides: {}, monthNotes: {}, loadedYear: null, loading: false })
      return
    }
    set({ household })
    if (!channel || channel.topic !== `realtime:cal-${household.id}`) {
      await teardownHousehold()
      channel = api.openSyncChannel(household.id, clientId, () => scheduleRefetch(150))
    }
    const year = state.loadedYear ?? new Date().getFullYear()
    await refetch(year)
  } catch (e) {
    showToast(errorText(e))
    set({ loading: false })
  }
}

function errorText(e: unknown): string {
  const text = e instanceof Error ? e.message : 'Something went wrong'
  // The database refuses writes for a lapsed household; say why in plain words.
  return isLockedError(text) ? LOCKED_MESSAGE : text
}

function scheduleRefetch(delay: number) {
  if (refetchTimer) window.clearTimeout(refetchTimer)
  refetchTimer = window.setTimeout(() => {
    refetchTimer = null
    void refetch(state.loadedYear ?? new Date().getFullYear())
  }, delay)
}

/** Reload people and all calendar data for a year (plus two months either side). */
export async function refetch(year: number): Promise<void> {
  const household = state.household
  if (!household) return
  set({ loading: true })
  try {
    const { from, to } = loadRangeForYear(year)
    const yms: string[] = []
    for (let cur = from.slice(0, 7); cur <= to.slice(0, 7); ) {
      yms.push(cur)
      const [y, m] = cur.split('-').map(Number)
      cur = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
    }
    const [fresh, people, range, monthNotes, gratitude, settings, countdowns] = await Promise.all([
      api.fetchHousehold(),
      api.fetchPeople(),
      api.fetchRange(household.id, from, to),
      api.fetchMonthNotes(household.id, yms),
      api.fetchGratitude(household.id, from, to),
      api.fetchMySettings(),
      api.fetchCountdowns(household.id, todayISO()),
    ])
    // Countdowns can sit beyond the yearly window; merge them in once each.
    const seen = new Set(range.events.map((e) => e.id))
    const events = sortEvents([...range.events, ...countdowns.filter((e) => !seen.has(e.id))])
    if (!fresh) {
      // Our membership vanished (e.g. removed in another tab).
      await teardownHousehold()
      set({ household: null, people: [], events: [], loading: false })
      return
    }
    const dayNotes: Record<string, string> = {}
    for (const n of range.dayNotes) dayNotes[n.date] = n.note
    const overrides: Record<string, Shift> = {}
    for (const o of range.overrides) overrides[overrideKey(o.person_id, o.date)] = o.shift
    const mn: Record<string, string> = {}
    for (const n of monthNotes) mn[n.ym] = n.note
    set((s) => ({
      household: fresh,
      people,
      events,
      dayNotes,
      overrides,
      monthNotes: mn,
      gratitude,
      settings,
      settingsLoaded: true,
      loadedYear: year,
      loading: false,
      version: s.version + 1,
    }))
    void syncDeviceTimeZone()
  } catch (e) {
    showToast(errorText(e))
    set({ loading: false })
  }
}

/** Called by the views when the visible year changes. */
export function ensureYearLoaded(year: number): void {
  if (state.loadedYear !== year && state.household && !state.loading) void refetch(year)
}

// ---------------------------------------------------------------------------
// Optimistic writes
// ---------------------------------------------------------------------------

async function mutate(apply: (s: AppState) => Partial<AppState>, write: () => Promise<void>, opts: { perUser?: boolean } = {}): Promise<boolean> {
  // Household content is read only once the subscription lapses; the database
  // would refuse anyway, so do not even try. Per user settings stay writable.
  if (!opts.perUser && !canWrite(state)) {
    showToast(LOCKED_MESSAGE)
    return false
  }
  set(apply)
  try {
    await write()
    void api.broadcastChange(channel, clientId)
    return true
  } catch (e) {
    showToast(errorText(e))
    scheduleRefetch(0)
    return false
  }
}

export function addEvent(input: EventInput): Promise<boolean> {
  const household = state.household
  const user = state.user
  if (!household || !user) return Promise.resolve(false)
  const id = crypto.randomUUID()
  const ev: CalEvent = { id, household_id: household.id, owner_id: user.id, created_at: new Date().toISOString(), ...input }
  return mutate(
    (s) => ({ events: sortEvents([...s.events, ev]) }),
    () => api.insertEvent(household.id, user.id, id, input),
  )
}

export function editEvent(id: string, patch: Partial<EventInput>): Promise<boolean> {
  return mutate(
    (s) => ({ events: sortEvents(s.events.map((e) => (e.id === id ? { ...e, ...patch } : e))) }),
    () => api.updateEvent(id, patch),
  )
}

export function removeEvent(id: string): Promise<boolean> {
  return mutate(
    (s) => ({ events: s.events.filter((e) => e.id !== id) }),
    () => api.deleteEvent(id),
  )
}

function sortEvents(list: CalEvent[]): CalEvent[] {
  return [...list].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1
    const at = a.start_time ?? '99'
    const bt = b.start_time ?? '99'
    if (at !== bt) return at < bt ? -1 : 1
    return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0
  })
}

export function saveDayNote(date: string, note: string): Promise<boolean> {
  const household = state.household
  if (!household) return Promise.resolve(false)
  return mutate(
    (s) => {
      const dayNotes = { ...s.dayNotes }
      if (note.trim()) dayNotes[date] = note.trim()
      else delete dayNotes[date]
      return { dayNotes }
    },
    () => api.setDayNote(household.id, date, note),
  )
}

export function saveMonthNote(ym: string, note: string): Promise<boolean> {
  const household = state.household
  if (!household) return Promise.resolve(false)
  return mutate(
    (s) => {
      const monthNotes = { ...s.monthNotes }
      if (note.trim()) monthNotes[ym] = note.trim()
      else delete monthNotes[ym]
      return { monthNotes }
    },
    () => api.setMonthNote(household.id, ym, note),
  )
}

export function setShiftOverride(personId: string, date: string, shift: Shift | null): Promise<boolean> {
  const household = state.household
  if (!household) return Promise.resolve(false)
  return mutate(
    (s) => {
      const overrides = { ...s.overrides }
      const k = overrideKey(personId, date)
      if (shift) overrides[k] = shift
      else delete overrides[k]
      return { overrides }
    },
    () => api.setOverride(household.id, personId, date, shift),
  )
}

// ---------------------------------------------------------------------------
// Paint mode: instant local changes, written in batches, undoable until Done.

interface PaintEntry extends ShiftChange {
  before: Shift | null
}

const PAINT_FLUSH_MS = 600
/** pending writes keyed by overrideKey; the last value for a day wins */
let paintQueue = new Map<string, ShiftChange>()
let paintTimer: number | null = null
let paintUndoStack: PaintEntry[][] = []

function applyChangesLocally(changes: ShiftChange[]): PaintEntry[] {
  const entries: PaintEntry[] = []
  set((s) => {
    const overrides = { ...s.overrides }
    for (const c of changes) {
      const k = overrideKey(c.personId, c.date)
      const before = overrides[k] ?? null
      if (before === c.shift) continue
      entries.push({ ...c, before })
      if (c.shift) overrides[k] = c.shift
      else delete overrides[k]
      paintQueue.set(k, c)
    }
    return { overrides }
  })
  return entries
}

function schedulePaintFlush() {
  if (paintTimer) window.clearTimeout(paintTimer)
  paintTimer = window.setTimeout(() => void paintFlush(), PAINT_FLUSH_MS)
}

function paintStats(delta: { added?: number; cleared?: number }) {
  set((s) => ({
    paint: {
      added: Math.max(0, s.paint.added + (delta.added ?? 0)),
      cleared: Math.max(0, s.paint.cleared + (delta.cleared ?? 0)),
      undoDepth: paintUndoStack.length,
    },
  }))
}

/**
 * Apply paint changes now and queue them for writing. One call is one undo
 * step; pass merge to extend the previous step (a drag paints many days as
 * one action). Returns how many days actually changed.
 */
export function paintApply(changes: ShiftChange[], opts: { merge?: boolean } = {}): number {
  if (!canWrite(state)) {
    showToast(LOCKED_MESSAGE)
    return 0
  }
  const entries = applyChangesLocally(changes)
  if (entries.length === 0) return 0
  if (opts.merge && paintUndoStack.length > 0) paintUndoStack[paintUndoStack.length - 1].push(...entries)
  else paintUndoStack.push(entries)
  paintStats({
    added: entries.filter((e) => e.shift !== null).length,
    cleared: entries.filter((e) => e.shift === null).length,
  })
  schedulePaintFlush()
  return entries.length
}

/** Reverse the last paint action or drag. */
export function paintUndo(): void {
  const last = paintUndoStack.pop()
  if (!last) return
  // Restore in reverse order so a day touched twice ends at its original value.
  const restore = [...last].reverse().map((e) => ({ personId: e.personId, date: e.date, shift: e.before }))
  applyChangesLocally(restore)
  paintStats({
    added: -last.filter((e) => e.shift !== null).length,
    cleared: -last.filter((e) => e.shift === null).length,
  })
  schedulePaintFlush()
}

/**
 * Write everything queued: one upsert for the sets, one delete per person
 * for the clears, then a single broadcast. On failure: toast, refetch, and
 * leave paint mode to the caller (it stays open).
 */
export async function paintFlush(): Promise<boolean> {
  if (paintTimer) {
    window.clearTimeout(paintTimer)
    paintTimer = null
  }
  const household = state.household
  if (paintQueue.size === 0 || !household) return true
  const batch = [...paintQueue.values()]
  paintQueue = new Map()
  try {
    const sets = batch.filter((c): c is ShiftChange & { shift: Shift } => c.shift !== null)
    const clears = new Map<string, string[]>()
    for (const c of batch) if (c.shift === null) clears.set(c.personId, [...(clears.get(c.personId) ?? []), c.date])
    await api.upsertOverrides(household.id, sets)
    for (const [personId, dates] of clears) await api.deleteOverrides(personId, dates)
    void api.broadcastChange(channel, clientId)
    return true
  } catch (e) {
    showToast(errorText(e))
    scheduleRefetch(0)
    return false
  }
}

/** Forget the undo history and counts (on Done). Pending writes are flushed first. */
export async function paintFinish(): Promise<boolean> {
  const ok = await paintFlush()
  paintUndoStack = []
  set({ paint: { added: 0, cleared: 0, undoDepth: 0 } })
  return ok
}

export const PERSON_COLORS = ['#2f6fd0', '#c2417a', '#5d7f2e', '#8a4fc7', '#0f8a8a', '#b5562b']

export function addPerson(name: string): Promise<boolean> {
  const household = state.household
  if (!household) return Promise.resolve(false)
  const id = crypto.randomUUID()
  const sort = state.people.length
  const color = PERSON_COLORS[sort % PERSON_COLORS.length]
  const person: Person = {
    id,
    household_id: household.id,
    user_id: null,
    name: name.trim(),
    color,
    roster: null,
    sort,
    created_at: new Date().toISOString(),
  }
  return mutate(
    (s) => ({ people: [...s.people, person] }),
    () => api.addPerson(household.id, id, person.name, color, sort),
  )
}

export function updatePerson(id: string, patch: Partial<{ name: string; color: string; roster: Roster | null }>): Promise<boolean> {
  return mutate(
    (s) => ({ people: s.people.map((p) => (p.id === id ? { ...p, ...patch } : p)) }),
    () => api.updatePerson(id, patch),
  )
}

export function removePerson(id: string): Promise<boolean> {
  return mutate(
    (s) => ({
      people: s.people.filter((p) => p.id !== id),
      events: s.events.map((e) => (e.person_id === id ? { ...e, person_id: null } : e)),
      overrides: Object.fromEntries(Object.entries(s.overrides).filter(([k]) => !k.startsWith(`${id}|`))),
    }),
    () => api.deletePerson(id),
  )
}

export function renameHousehold(name: string): Promise<boolean> {
  const household = state.household
  if (!household) return Promise.resolve(false)
  return mutate(
    (s) => ({ household: s.household ? { ...s.household, name: name.trim() } : s.household }),
    () => api.renameHousehold(household.id, name.trim()),
  )
}

/** The household's shift labels, colours and on/off, with defaults filled in. */
export function shiftTypesOf(s: AppState): ShiftTypes {
  return normaliseShiftTypes(s.household?.shift_types ?? null)
}

export function setShiftTypes(types: ShiftTypes): Promise<boolean> {
  const household = state.household
  if (!household) return Promise.resolve(false)
  const stored = compactShiftTypes(normaliseShiftTypes(types))
  return mutate(
    (s) => ({ household: s.household ? { ...s.household, shift_types: stored } : s.household }),
    () => api.setShiftTypes(household.id, stored),
  )
}

export function setHouseholdType(type: HouseholdType): Promise<boolean> {
  const household = state.household
  if (!household) return Promise.resolve(false)
  return mutate(
    (s) => ({ household: s.household ? { ...s.household, type } : s.household }),
    () => api.setHouseholdType(household.id, type),
  )
}

/** Audience wording for the current household (family wording before one exists). */
// ---------------------------------------------------------------------------
// Billing

/** Trial, active, grace or locked for the loaded household. Locked when none is loaded. */
export function access(s: AppState, now: Date = new Date()): AccessState {
  if (!s.household) return { kind: 'locked', daysLeft: 0, canWrite: false }
  return accessState(s.household, now)
}

export function canWrite(s: AppState): boolean {
  return access(s).canWrite
}

/** The person row of whoever pays, if they are a signed in member. */
export function billingOwnerPerson(s: AppState): Person | null {
  const owner = s.household?.billing_owner
  return owner ? s.people.find((p) => p.user_id === owner) ?? null : null
}

export function isBillingOwner(s: AppState): boolean {
  return !!s.user && !!s.household?.billing_owner && s.household.billing_owner === s.user.id
}

/** Sends the browser to Stripe Checkout. Resolves false (after a toast) if that failed. */
export async function startCheckout(plan: api.BillingPlan): Promise<boolean> {
  try {
    const { url } = await api.createCheckoutSession(plan)
    window.location.assign(url)
    return true
  } catch (e) {
    showToast(errorText(e))
    return false
  }
}

/** Sends the billing owner to the Stripe customer portal. */
export async function openBillingPortal(): Promise<boolean> {
  try {
    const { url } = await api.createPortalSession()
    window.location.assign(url)
    return true
  } catch (e) {
    showToast(errorText(e))
    return false
  }
}

/** Re-reads the household only (cheap), so the banner updates after Checkout or the portal. */
export async function refreshHousehold(): Promise<Household | null> {
  const fresh = await api.fetchHousehold()
  if (fresh) set({ household: fresh })
  return fresh
}

/**
 * After returning from Checkout the webhook may still be in flight. Poll the
 * household every 2 seconds for up to maxMs until it reports an active
 * subscription. Resolves true when it does.
 */
export async function waitForSubscription(maxMs = 20_000): Promise<boolean> {
  const started = Date.now()
  for (;;) {
    try {
      const fresh = await refreshHousehold()
      if (fresh && accessState(fresh).kind === 'active') return true
    } catch {
      /* try again until the deadline */
    }
    if (Date.now() - started >= maxMs) return false
    await new Promise((r) => window.setTimeout(r, 2000))
  }
}

export function householdCopy(s: AppState): Copy {
  return copyFor(s.household?.type)
}

/** Whether the who's home strip shows: the user's choice, else the type default. */
export function showWhosHome(s: AppState): boolean {
  const choice = s.settings?.show_whos_home
  if (choice === true || choice === false) return choice
  return whosHomeDefault(s.household?.type ?? 'family')
}

// ---------------------------------------------------------------------------
// Onboarding and sign out
// ---------------------------------------------------------------------------

export async function createHousehold(name: string, myName: string, type: HouseholdType): Promise<void> {
  await api.createHousehold(name.trim(), myName.trim(), type)
  await loadHousehold()
}

export async function joinHousehold(code: string, myName: string): Promise<void> {
  await api.joinHousehold(code.trim(), myName.trim())
  await loadHousehold()
}

export async function signOut(): Promise<void> {
  await teardownHousehold()
  set({ ...initial, authStatus: 'signedOut' })
  try {
    await api.signOut()
  } catch (e) {
    showToast(errorText(e))
  }
}

// ---------------------------------------------------------------------------
// Gratitude
// ---------------------------------------------------------------------------

export function defaultSettings(userId: string): UserSettings {
  return {
    user_id: userId,
    reminders_on: true,
    reminder_time: '20:00',
    timezone: deviceTimeZone(),
    share_gratitude: false,
    last_notified_date: null,
    last_month_summary_seen: null,
    last_year_memory_seen: null,
    show_whos_home: null,
    show_roster_countdown: true,
  }
}

/** Settings with defaults filled in for a user who has never saved any. */
export function effectiveSettings(s: AppState): UserSettings {
  return s.settings ?? defaultSettings(s.user?.id ?? '')
}

let tzSynced = false

/** Keep the stored time zone in step with the device, once per session. */
async function syncDeviceTimeZone() {
  if (tzSynced || !state.user) return
  const tz = deviceTimeZone()
  const current = effectiveSettings(state)
  if (state.settings && state.settings.timezone === tz) {
    tzSynced = true
    return
  }
  tzSynced = true
  try {
    await api.upsertMySettings(state.user.id, { ...(state.settings ? {} : stripUserId(current)), timezone: tz })
    set((s) => ({ settings: { ...effectiveSettings(s), timezone: tz } }))
  } catch {
    // Not worth a toast; the next refetch will try again.
    tzSynced = false
  }
}

function stripUserId(s: UserSettings): UserSettingsPatch {
  const { user_id: _ignored, ...rest } = s
  return rest
}

export function updateSettings(patch: UserSettingsPatch): Promise<boolean> {
  const user = state.user
  if (!user) return Promise.resolve(false)
  const base = state.settings ? {} : stripUserId(effectiveSettings(state))
  return mutate(
    (s) => ({ settings: { ...effectiveSettings(s), ...patch } }),
    () => api.upsertMySettings(user.id, { ...base, ...patch }),
    { perUser: true },
  )
}

export function myEntryOn(s: AppState, iso: string): GratitudeEntry | undefined {
  return s.gratitude.find((g) => g.date === iso && g.user_id === s.user?.id)
}

export function sharedEntriesOn(s: AppState, iso: string): GratitudeEntry[] {
  return s.gratitude.filter((g) => g.date === iso && g.user_id !== s.user?.id)
}

export function myGratitudeDates(s: AppState): Set<string> {
  return new Set(s.gratitude.filter((g) => g.user_id === s.user?.id).map((g) => g.date))
}

export function saveGratitude(date: string, item1: string, item2: string): Promise<boolean> {
  const household = state.household
  const user = state.user
  if (!household || !user) return Promise.resolve(false)
  const existing = myEntryOn(state, date)
  const id = existing?.id ?? crypto.randomUUID()
  const now = new Date().toISOString()
  const entry: GratitudeEntry = {
    id,
    user_id: user.id,
    household_id: household.id,
    date,
    item1: item1.trim(),
    item2: item2.trim(),
    created_at: existing?.created_at ?? now,
    updated_at: now,
  }
  return mutate(
    (s) => ({ gratitude: [...s.gratitude.filter((g) => g.id !== id), entry].sort((a, b) => a.date.localeCompare(b.date)) }),
    () => api.upsertGratitude(household.id, user.id, id, date, entry.item1, entry.item2),
  )
}

export function removeGratitude(id: string): Promise<boolean> {
  return mutate(
    (s) => ({ gratitude: s.gratitude.filter((g) => g.id !== id) }),
    () => api.deleteGratitude(id),
  )
}

export async function registerPushSubscription(endpoint: string, p256dh: string, auth: string): Promise<void> {
  if (!state.user) throw new Error('Sign in first')
  await api.savePushSubscription(state.user.id, endpoint, p256dh, auth)
}

export async function unregisterPushSubscription(endpoint: string): Promise<void> {
  await api.deletePushSubscription(endpoint)
}

export async function loadMyEntries(from: string, to: string): Promise<GratitudeEntry[]> {
  if (!state.user) return []
  return api.fetchMyGratitude(state.user.id, from, to)
}

/** Every date I have written on, oldest first. */
export async function loadMyGratitudeDates(): Promise<string[]> {
  if (!state.user) return []
  return api.fetchMyGratitudeDates(state.user.id)
}

export type DueSummaryWithEntries =
  | { kind: 'month'; ym: string; entries: GratitudeEntry[] }
  | { kind: 'year'; year: number; entries: GratitudeEntry[] }

/** Work out whether a month summary or year memory should greet the user now. */
export async function checkDueSummary(): Promise<DueSummaryWithEntries | null> {
  if (!state.user || !state.settingsLoaded) return null
  const settings = effectiveSettings(state)
  const dates = await loadMyGratitudeDates()
  if (dates.length === 0) return null
  const months = new Set(dates.map((d) => d.slice(0, 7)))
  const years = new Set(dates.map((d) => Number(d.slice(0, 4))))
  const due: DueSummary = whichSummaryIsDue({
    todayLocal: localNow(new Date(), settings.timezone).date,
    lastMonthSeen: settings.last_month_summary_seen,
    lastYearSeen: settings.last_year_memory_seen,
    monthHasEntries: (ym) => months.has(ym),
    yearHasEntries: (y) => years.has(y),
  })
  if (!due) return null
  if (due.kind === 'month') {
    const entries = await loadMyEntries(`${due.ym}-01`, `${due.ym}-31`)
    return { kind: 'month', ym: due.ym, entries }
  }
  const entries = await loadMyEntries(`${due.year}-01-01`, `${due.year}-12-31`)
  return { kind: 'year', year: due.year, entries }
}

export function markSummarySeen(due: DueSummaryWithEntries): Promise<boolean> {
  const settings = effectiveSettings(state)
  if (due.kind === 'month') {
    if (settings.last_month_summary_seen && settings.last_month_summary_seen >= due.ym) return Promise.resolve(true)
    return updateSettings({ last_month_summary_seen: due.ym })
  }
  if (settings.last_year_memory_seen && settings.last_year_memory_seen >= due.year) return Promise.resolve(true)
  return updateSettings({ last_year_memory_seen: due.year })
}

/** The viewer's own person row, if they have one. */
export function viewerPerson(s: AppState): Person | null {
  return s.people.find((p) => p.user_id && p.user_id === s.user?.id) ?? null
}

/** Helpers for views */
export function eventsOn(events: CalEvent[], iso: string): CalEvent[] {
  return events.filter((e) => e.date <= iso && (e.end_date ?? e.date) >= iso)
}

export function monthKey(iso: string): string {
  return ymOf(iso)
}
