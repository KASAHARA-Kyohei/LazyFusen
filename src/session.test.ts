import { expect, test, vi } from 'vitest'
import { BackupQueue } from './session'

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
