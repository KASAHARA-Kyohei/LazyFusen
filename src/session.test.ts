import { expect, test, vi } from 'vitest'
import { BackupQueue, backupText, incompleteCharacter, restoreText } from './session'

test('coalesces backup changes and flushes the latest content before closing', async () => {
  vi.useFakeTimers()
  try {
    let document = '一'
    const writes: string[] = []
    const pending: (() => void)[] = []
    const queue = new BackupQueue(async () => {
      writes.push(document)
      await new Promise<void>(resolve => pending.push(resolve))
    }, error => { throw error }, 100)
    queue.mark()
    document = '一二'
    queue.mark()
    await vi.advanceTimersByTimeAsync(100)
    expect(writes).toEqual(['一二'])
    document = '一二三'
    queue.mark()
    const flushed = queue.flush()
    pending.shift()?.()
    await vi.advanceTimersByTimeAsync(0)
    expect(writes).toEqual(['一二', '一二三'])
    pending.shift()?.()
    await flushed
    await vi.runAllTimersAsync()
    expect(writes).toHaveLength(2)
  } finally { vi.useRealTimers() }
})

test('preserves complete Unicode, literal escape sequences and Windows paths without re-encoding', () => {
  for (const text of [null, '', '𠮷野家😀', String.raw`C:\Users\日本語\uD83D.txt`]) {
    expect(backupText(text)).toEqual({ text })
    expect(restoreText({ text })).toBe(text)
  }
})

test('round-trips incomplete UTF-16 through a Unicode-safe session payload', () => {
  for (const text of ['\ud83dX\ude00ABC', '末尾\ud83d', '\ude00', '😀\n"\\\ud800']) {
    const snapshot = backupText(text)
    expect(snapshot.textEscaped).toBe(true)
    expect(incompleteCharacter(snapshot.text!)).toBe(-1)
    expect(restoreText(JSON.parse(JSON.stringify(snapshot)))).toBe(text)
  }
})
