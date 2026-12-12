import { useSyncExternalStore } from 'react'

export interface Toast {
  id: number
  text: string
  kind: 'error' | 'info'
}

let toasts: Toast[] = []
let nextId = 1
const listeners = new Set<() => void>()

function emit() {
  for (const l of listeners) l()
}

export function showToast(text: string, kind: Toast['kind'] = 'error', ms = 4000): void {
  const id = nextId++
  toasts = [...toasts, { id, text, kind }]
  emit()
  window.setTimeout(() => dismissToast(id), ms)
}

export function dismissToast(id: number): void {
  if (!toasts.some((t) => t.id === id)) return
  toasts = toasts.filter((t) => t.id !== id)
  emit()
}

export function useToasts(): Toast[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => toasts,
    () => toasts,
  )
}
