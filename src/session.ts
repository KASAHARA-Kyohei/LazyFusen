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
  dirty: boolean
  anchor: number
  head: number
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
