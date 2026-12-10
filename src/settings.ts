import { validateBindings, validateExAliases } from './bindings'
import type { Bindings, ExAliases } from './bindings'

export type Settings = {
  theme: 'dark' | 'light'
  vim: boolean
  numbers: 'absolute' | 'relative' | 'off'
  wrap: boolean
  fontSize: number
  cursorAnimationMs: number
  bindings: Bindings
  exAliases: ExAliases
  hidden: boolean
  autoSave: boolean
}

export const cursorAnimationMaxMs = 160

export const defaults: Settings = { theme: 'dark', vim: true, numbers: 'absolute', wrap: true, fontSize: 14, cursorAnimationMs: 80, bindings: {}, exAliases: {}, hidden: false, autoSave: false }

export function readSettings(): Settings {
  try {
    const value: Partial<Settings> = JSON.parse(localStorage.getItem('lazyfusen.settings') ?? '{}')
    const duration = value.cursorAnimationMs
    return {
      ...defaults,
      ...value,
      cursorAnimationMs: typeof duration === 'number' && Number.isFinite(duration)
        ? Math.max(0, Math.min(cursorAnimationMaxMs, duration))
        : defaults.cursorAnimationMs,
      bindings: validateBindings(value.bindings ?? {}),
      exAliases: validateExAliases(value.exAliases ?? {}),
    }
  } catch {
    return defaults
  }
}

export function persistSettings(settings: Settings) {
  localStorage.setItem('lazyfusen.settings', JSON.stringify(settings))
}
