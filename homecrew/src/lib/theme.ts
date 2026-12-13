/** Appearance: light is the default everywhere, dark and "match phone" are opt in from Settings. */
export type Theme = 'light' | 'dark' | 'system'

export const THEME_KEY = 'homecrew.theme'
export const THEMES: { value: Theme; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'Match phone' },
]

const HEADER_LIGHT = '#2f6fd0'
const HEADER_DARK = '#171e27'

export function isTheme(x: unknown): x is Theme {
  return x === 'light' || x === 'dark' || x === 'system'
}

export function readTheme(): Theme {
  try {
    const v = localStorage.getItem(THEME_KEY)
    return isTheme(v) ? v : 'light'
  } catch {
    return 'light'
  }
}

export function saveTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {
    /* storage unavailable */
  }
}

/** Whether the page shows dark colours for this choice right now. */
export function isDark(theme: Theme, prefersDark: boolean): boolean {
  return theme === 'dark' || (theme === 'system' && prefersDark)
}

/** Put the choice on <html> so the CSS tokens follow it, and keep the browser chrome colour in step. */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement
  root.dataset.theme = theme
  const prefersDark = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
  const meta = document.querySelector('meta[name="theme-color"]')
  meta?.setAttribute('content', isDark(theme, prefersDark) ? HEADER_DARK : HEADER_LIGHT)
}
