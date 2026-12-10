export type Settings = {
  theme: 'dark' | 'light'
  vim: boolean
  numbers: 'absolute' | 'relative' | 'off'
  wrap: boolean
  fontSize: number
}

export const defaults: Settings = { theme: 'dark', vim: true, numbers: 'absolute', wrap: true, fontSize: 14 }

export function readSettings(): Settings {
  try {
    const value: Partial<Settings> = JSON.parse(localStorage.getItem('lazyfusen.settings') ?? '{}')
    return { ...defaults, ...value }
  } catch {
    return defaults
  }
}

export function persistSettings(settings: Settings) {
  localStorage.setItem('lazyfusen.settings', JSON.stringify(settings))
}
