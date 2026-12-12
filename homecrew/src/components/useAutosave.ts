import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Text that mirrors a remote value and saves itself after the user stops
 * typing (or on flush). Remote changes only replace the text when there are
 * no unsaved local edits.
 */
export function useAutosaveText(remote: string, save: (value: string) => Promise<boolean>, delay = 700) {
  const [text, setText] = useState(remote)
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle')
  const dirty = useRef(false)
  const timer = useRef<number | null>(null)
  const latest = useRef(text)
  const savedValue = useRef(remote)

  useEffect(() => {
    latest.current = text
  }, [text])

  useEffect(() => {
    if (!dirty.current) {
      setText(remote)
      savedValue.current = remote
    }
  }, [remote])

  const flush = useCallback(async () => {
    if (timer.current) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
    if (!dirty.current) return
    const value = latest.current
    if (value.trim() === savedValue.current.trim()) {
      dirty.current = false
      return
    }
    setStatus('saving')
    const ok = await save(value)
    if (ok) {
      savedValue.current = value
      if (latest.current === value) dirty.current = false
      setStatus('saved')
      window.setTimeout(() => setStatus('idle'), 1500)
    } else {
      setStatus('idle')
    }
  }, [save])

  const onChange = useCallback(
    (value: string) => {
      setText(value)
      latest.current = value
      dirty.current = true
      if (timer.current) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => void flush(), delay)
    },
    [flush, delay],
  )

  useEffect(() => {
    return () => {
      if (timer.current) window.clearTimeout(timer.current)
      if (dirty.current && latest.current.trim() !== savedValue.current.trim()) void save(latest.current)
    }
  }, [save])

  return { text, onChange, flush, status }
}
