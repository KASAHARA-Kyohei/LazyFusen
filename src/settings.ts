import { defaultWindowShortcut, normalizeWindowShortcut, validateInsertEscape, validateBindings, validateExAliases } from './bindings'
import type { Bindings, ExAliases } from './bindings'
import { systemLocale, type Locale } from './i18n'

export type Settings = {
  locale: Locale
  theme: 'dark' | 'light'
  vim: boolean
  numbers: 'absolute' | 'relative' | 'off'
  wrap: boolean
  fontSize: number
  cursorAnimationMs: number
  scrollAnimationMs: number
  insertEscape: string
  bindings: Bindings
  exAliases: ExAliases
  hidden: boolean
  autoSave: boolean
  alwaysOnTop: boolean
  windowShortcut: string | null
  windowOpacity: number
}

export const cursorAnimationMaxMs = 160
export const scrollAnimationMaxMs = 320
export const windowOpacityMin = 50

export const defaults: Settings = { locale: systemLocale(globalThis.navigator?.language ?? 'en'), theme: 'dark', vim: true, numbers: 'absolute', wrap: true, fontSize: 14, cursorAnimationMs: 80, scrollAnimationMs: 160, insertEscape: '', bindings: {}, exAliases: {}, hidden: false, autoSave: false, alwaysOnTop: false, windowShortcut: defaultWindowShortcut, windowOpacity: 100 }

function readDuration(value: unknown, fallback: number, maximum: number) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(maximum, value))
    : fallback
}

export function readSettings(): Settings {
  try {
    const value: Partial<Settings> = JSON.parse(localStorage.getItem('lazyfusen.settings') ?? '{}')
    return {
      ...defaults,
      ...value,
      locale: value.locale === 'ja' || value.locale === 'en' ? value.locale : defaults.locale,
      cursorAnimationMs: readDuration(value.cursorAnimationMs, defaults.cursorAnimationMs, cursorAnimationMaxMs),
      scrollAnimationMs: readDuration(value.scrollAnimationMs, defaults.scrollAnimationMs, scrollAnimationMaxMs),
      alwaysOnTop: value.alwaysOnTop === true,
      windowShortcut: value.windowShortcut === null ? null : typeof value.windowShortcut === 'string'
        ? normalizeWindowShortcut(value.windowShortcut) ?? defaults.windowShortcut : defaults.windowShortcut,
      windowOpacity: Math.max(windowOpacityMin, Math.round(readDuration(value.windowOpacity, defaults.windowOpacity, 100))),
      insertEscape: validateInsertEscape(value.insertEscape ?? ''),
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
