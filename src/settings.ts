import { validateBindings } from './bindings'
import type { Bindings } from './bindings'

export type Settings = {
  theme: 'dark' | 'light'
  vim: boolean
  numbers: 'absolute' | 'relative' | 'off'
  wrap: boolean
  fontSize: number
  bindings: Bindings
  hidden: boolean
}

export const defaults: Settings = { theme: 'dark', vim: true, numbers: 'absolute', wrap: true, fontSize: 14, bindings: {}, hidden: false }

export function readSettings(): Settings {
  try {
    const value: Partial<Settings> = JSON.parse(localStorage.getItem('lazyfusen.settings') ?? '{}')
    return { ...defaults, ...value, bindings: validateBindings(value.bindings ?? {}) }
  } catch {
    return defaults
  }
}

export function persistSettings(settings: Settings) {
  localStorage.setItem('lazyfusen.settings', JSON.stringify(settings))
}
