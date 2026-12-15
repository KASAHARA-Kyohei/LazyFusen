import type { Format } from './native'

export type SavedTab = {
  path: string | null
  name: string
  format: Format
  savedFormat: Format
  language: string
  autoLanguage: boolean
  revision: string | null
  text: string | null
  textEscaped?: boolean
  dirty: boolean
  anchor: number
  head: number
}

// In Unicode mode a valid UTF-16 pair is a single code point outside this range.
export function incompleteCharacter(text: string) {
  return text.search(/[\uD800-\uDFFF]/u)
}

// Rust strings require valid Unicode. Quote only affected snapshots so JSON
// transport preserves the original code units and cursor offsets exactly.
export function backupText(text: string | null): Pick<SavedTab, 'text' | 'textEscaped'> {
  if (text === null || incompleteCharacter(text) < 0) return { text }
  return { text: JSON.stringify(text), textEscaped: true }
}

export function restoreText(tab: Pick<SavedTab, 'text' | 'textEscaped'>) {
  if (!tab.textEscaped || tab.text === null) return tab.text
  const decoded: unknown = JSON.parse(tab.text)
  if (typeof decoded !== 'string') throw new Error('Invalid recovery text')
  return decoded
}

export type SavedSession = {
  version: 1
  tabs: SavedTab[]
  primary: number
  secondary: number | null
  activeSecondary: boolean
  split: 'horizontal' | 'vertical' | null
  root: string | null
  recent: string[]
  explorer: boolean
  explorerWidth: number
}

export type Restore = { session: SavedSession | null; warning: string | null }

export class BackupQueue {
  private version = 0
  private saved = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  private pending: Promise<void> | undefined

  constructor(
    private persist: () => Promise<void>,
    private report: (error: unknown) => void,
    private interval = 700,
  ) {}

  mark = () => {
    this.version += 1
    if (this.timer !== undefined) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      void this.write().catch(this.report)
    }, this.interval)
  }

  private async write() {
    while (this.pending) await this.pending
    if (this.saved === this.version) return
    const version = this.version
    const pending = this.persist().then(() => { this.saved = version })
    this.pending = pending
    try { await pending } finally { if (this.pending === pending) this.pending = undefined }
  }

  async flush() {
    while (this.saved !== this.version) {
      clearTimeout(this.timer)
      this.timer = undefined
      await this.write()
    }
  }

  cancel() {
    clearTimeout(this.timer)
    this.timer = undefined
  }
}
