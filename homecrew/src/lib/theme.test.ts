import { describe, expect, it, beforeEach, vi } from 'vitest'
import { isDark, isTheme, readTheme, saveTheme, THEME_KEY } from './theme'

describe('theme', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      clear: () => store.clear(),
    })
  })

  it('defaults to light, whatever the phone prefers', () => {
    expect(readTheme()).toBe('light')
    localStorage.setItem(THEME_KEY, 'purple')
    expect(readTheme()).toBe('light')
  })

  it('round trips a saved choice', () => {
    saveTheme('system')
    expect(readTheme()).toBe('system')
    saveTheme('dark')
    expect(readTheme()).toBe('dark')
  })

  it('only match phone follows the phone setting', () => {
    expect(isDark('light', true)).toBe(false)
    expect(isDark('dark', false)).toBe(true)
    expect(isDark('system', true)).toBe(true)
    expect(isDark('system', false)).toBe(false)
    expect(isTheme('system')).toBe(true)
    expect(isTheme('auto')).toBe(false)
  })
})
