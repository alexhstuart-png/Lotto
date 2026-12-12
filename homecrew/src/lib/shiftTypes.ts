// Shift types a household can tailor: the label, the colour, and whether
// the type is offered at all. Stored as cal_households.shift_types (jsonb),
// null meaning the defaults. Day, Night and Off are always on because
// repeating rosters produce them; Leave and Event can be switched off.
import type { Shift } from './roster'

export interface ShiftType {
  label: string
  /** #rrggbb */
  color: string
  enabled: boolean
}

export type ShiftTypes = Record<Shift, ShiftType>

export const SHIFT_ORDER: Shift[] = ['D', 'N', 'O', 'L', 'E']
export const ALWAYS_ON: Shift[] = ['D', 'N', 'O']

export const DEFAULT_SHIFT_TYPES: ShiftTypes = {
  D: { label: 'Day', color: '#f2b53a', enabled: true },
  N: { label: 'Night', color: '#5566d6', enabled: true },
  O: { label: 'Off', color: '#5fb77a', enabled: true },
  L: { label: 'Leave', color: '#b57ad6', enabled: true },
  E: { label: 'Event', color: '#e0646e', enabled: true },
}

/** Palette offered in Settings. Any #rrggbb is accepted too. */
export const SHIFT_COLORS = ['#f2b53a', '#e8893a', '#e0646e', '#c2417a', '#8a4fc7', '#5566d6', '#2f6fd0', '#0f8a8a', '#5fb77a', '#5d7f2e', '#7a7f8a', '#3a3f4a']

export const MAX_SHIFT_LABEL = 16

const HEX_RE = /^#[0-9a-f]{6}$/i

export function isShift(x: unknown): x is Shift {
  return x === 'D' || x === 'N' || x === 'O' || x === 'L' || x === 'E'
}

/** Defaults filled in for anything missing or malformed in a stored value. */
export function normaliseShiftTypes(raw: unknown): ShiftTypes {
  const out = {} as ShiftTypes
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  for (const s of SHIFT_ORDER) {
    const d = DEFAULT_SHIFT_TYPES[s]
    const v = src[s] && typeof src[s] === 'object' ? (src[s] as Record<string, unknown>) : {}
    const label = typeof v.label === 'string' && v.label.trim() ? v.label.trim().slice(0, MAX_SHIFT_LABEL) : d.label
    const color = typeof v.color === 'string' && HEX_RE.test(v.color) ? v.color.toLowerCase() : d.color
    const enabled = ALWAYS_ON.includes(s) ? true : typeof v.enabled === 'boolean' ? v.enabled : d.enabled
    out[s] = { label, color, enabled }
  }
  return out
}

/** The types offered when choosing a shift, in display order. */
export function enabledShifts(types: ShiftTypes): Shift[] {
  return SHIFT_ORDER.filter((s) => types[s].enabled)
}

export function shiftLabel(types: ShiftTypes, s: Shift): string {
  return types[s].label
}

/** The letter shown on a tag: the label's first letter. */
export function shiftLetter(types: ShiftTypes, s: Shift): string {
  const first = types[s].label.trim().charAt(0)
  return first ? first.toUpperCase() : s
}

function rgb(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
}

function toHex([r, g, b]: [number, number, number]): string {
  return '#' + [r, g, b].map((n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0')).join('')
}

/** Mix `amount` of `hex` with `base` (0 = base, 1 = hex). */
function mix(hex: string, base: [number, number, number], amount: number): string {
  const c = rgb(hex)
  return toHex([base[0] + (c[0] - base[0]) * amount, base[1] + (c[1] - base[1]) * amount, base[2] + (c[2] - base[2]) * amount])
}

/**
 * Text colour that reads on a tag of this colour: a much darker shade of the
 * colour itself on light backgrounds, white on dark ones.
 */
export function inkFor(hex: string): string {
  const [r, g, b] = rgb(hex)
  const yiq = (r * 299 + g * 587 + b * 114) / 1000
  return yiq >= 140 ? mix(hex, [0, 0, 0], 0.38) : '#ffffff'
}

/** CSS custom properties for the current colours, applied on the app shell. */
export function shiftCssVars(types: ShiftTypes): Record<string, string> {
  const vars: Record<string, string> = {}
  for (const s of SHIFT_ORDER) {
    const k = s.toLowerCase()
    vars[`--shift-${k}`] = types[s].color
    vars[`--shift-${k}-ink`] = inkFor(types[s].color)
  }
  return vars
}

/** Only what differs from the defaults is worth storing; null when nothing does. */
export function compactShiftTypes(types: ShiftTypes): ShiftTypes | null {
  const same = SHIFT_ORDER.every((s) => {
    const a = types[s]
    const d = DEFAULT_SHIFT_TYPES[s]
    return a.label === d.label && a.color === d.color && a.enabled === d.enabled
  })
  return same ? null : types
}
