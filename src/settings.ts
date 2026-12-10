import { validateBindings, validateExAliases } from './bindings'
import type { Bindings, ExAliases } from './bindings'

export type Settings = {
  theme: 'dark' | 'light'
  vim: boolean
  numbers: 'absolute' | 'relative' | 'off'
  wrap: boolean
  fontSize: number
  bindings: Bindings
  exAliases: ExAliases
  hidden: boolean
  autoSave: boolean
}

export const defaults: Settings = { theme: 'dark', vim: true, numbers: 'absolute', wrap: true, fontSize: 14, bindings: {}, exAliases: {}, hidden: false, autoSave: false }

export function readSettings(): Settings {
  try {
    const value: Partial<Settings> = JSON.parse(localStorage.getItem('lazyfusen.settings') ?? '{}')
    return { ...defaults, ...value, bindings: validateBindings(value.bindings ?? {}), exAliases: validateExAliases(value.exAliases ?? {}) }
  } catch {
    return defaults
  }
}

export function persistSettings(settings: Settings) {
  localStorage.setItem('lazyfusen.settings', JSON.stringify(settings))
}
