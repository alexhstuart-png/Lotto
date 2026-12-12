/**
 * One store for everything the signed in household sees. Plain
 * useSyncExternalStore, no library. Writes are optimistic: the local state
 * changes first, the request runs, and on failure we toast and refetch.
 */
import type { RealtimeChannel, Session, User } from '@supabase/supabase-js'
import { useSyncExternalStore } from 'react'
import * as api from '../lib/api'
import { loadRangeForYear, ymOf } from '../lib/dates'
import { overrideKey, type Roster, type Shift } from '../lib/roster'
import { supabase } from '../lib/supabase'
import type { CalEvent, EventInput, Household, Person } from '../lib/types'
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
  /** bumped whenever a refetch completes, for "saved elsewhere" hints */
  version: number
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
  version: 0,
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
  return e instanceof Error ? e.message : 'Something went wrong'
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
    const [fresh, people, range, monthNotes] = await Promise.all([
      api.fetchHousehold(),
      api.fetchPeople(),
      api.fetchRange(household.id, from, to),
      api.fetchMonthNotes(household.id, yms),
    ])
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
      events: range.events,
      dayNotes,
      overrides,
      monthNotes: mn,
      loadedYear: year,
      loading: false,
      version: s.version + 1,
    }))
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

async function mutate(apply: (s: AppState) => Partial<AppState>, write: () => Promise<void>): Promise<boolean> {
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
  if (!household) return Promise.resolve(false)
  const id = crypto.randomUUID()
  const ev: CalEvent = { id, household_id: household.id, created_at: new Date().toISOString(), ...input }
  return mutate(
    (s) => ({ events: sortEvents([...s.events, ev]) }),
    () => api.insertEvent(household.id, id, input),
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

// ---------------------------------------------------------------------------
// Onboarding and sign out
// ---------------------------------------------------------------------------

export async function createHousehold(name: string, myName: string): Promise<void> {
  await api.createHousehold(name.trim(), myName.trim())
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

/** Helpers for views */
export function eventsOn(events: CalEvent[], iso: string): CalEvent[] {
  return events.filter((e) => e.date <= iso && (e.end_date ?? e.date) >= iso)
}

export function monthKey(iso: string): string {
  return ymOf(iso)
}
