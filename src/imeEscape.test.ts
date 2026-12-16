import { afterEach, expect, test, vi } from 'vitest'
import type { EditorView } from '@codemirror/view'
import { blockVimTextInput, watchImeEscape } from './imeEscape'

const { cm, handle, current } = vi.hoisted(() => ({
  current: vi.fn(), cm: { state: { vim: { insertMode: true } } }, handle: vi.fn(),
}))
vi.mock('@replit/codemirror-vim', () => ({ getCM: current, Vim: { multiSelectHandleKey: handle } }))

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks() })

test.each([true, false])('blocks raw NORMAL input with compositionStarted=%s', compositionStarted => {
  const view = { compositionStarted } as EditorView
  current.mockReturnValueOnce({ state: { vim: { insertMode: false } } })
  expect(blockVimTextInput(view)).toBe(true)
  current.mockReturnValueOnce(cm)
  expect(blockVimTextInput(view)).toBe(false)
  current.mockReturnValueOnce(null)
  expect(blockVimTextInput(view)).toBe(false)
  current.mockReturnValueOnce({ state: { vim: { insertMode: false } }, curOp: { isVimOp: true } })
  expect(blockVimTextInput(view)).toBe(false)
})

test('IME Escape waits for composition and ignores unrelated keys and focus loss', () => {
  current.mockReturnValue(cm)
  vi.useFakeTimers()
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout, clearTimeout }))
  const content = new EventTarget()
  const view = { contentDOM: content, hasFocus: true, compositionStarted: true }
  const escape = watchImeEscape(view as unknown as EditorView)
  const key = { key: 'Process', keyCode: 229, code: 'Escape', target: content } as unknown as KeyboardEvent
  escape.request(key)
  expect(handle).not.toHaveBeenCalled()
  view.compositionStarted = false
  content.dispatchEvent(new Event('compositionend'))
  vi.runAllTimers()
  expect(handle).toHaveBeenCalledWith(cm, '<Esc>', 'user')
  escape.request({ ...key, code: 'KeyJ' })
  view.compositionStarted = true
  escape.request(key)
  content.dispatchEvent(new Event('blur'))
  view.compositionStarted = false
  content.dispatchEvent(new Event('compositionend'))
  vi.runAllTimers()
  expect(handle).toHaveBeenCalledTimes(1)
  escape.destroy()
})
