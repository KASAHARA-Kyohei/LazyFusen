import { afterEach, expect, test, vi } from 'vitest'
import { EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { Vim } from '@replit/codemirror-vim'
import { readClipboard, writeClipboard } from './native'
import { VimClipboard } from './vimClipboard'

vi.mock('./native', () => ({ readClipboard: vi.fn(), writeClipboard: vi.fn() }))
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks() })

test('exports completed yanks, including repeated lines, but not deletions or named registers', async () => {
  const bridge = new VimClipboard(vi.fn())
  const registers = Vim.getRegisterController()
  for (let i = 0; i < 2; i++) {
    registers.pushText(undefined, 'yank', '日本語', true)
    bridge.afterKey()
    bridge.afterKey()
  }
  registers.pushText(undefined, 'delete', '削除')
  bridge.afterKey()
  registers.pushText('a', 'yank', '非公開')
  bridge.afterKey()
  await vi.waitFor(() => expect(writeClipboard).toHaveBeenCalledTimes(2))
  expect(vi.mocked(writeClipboard).mock.calls).toEqual([['日本語\n'], ['日本語\n']])
})

test('imports CRLF text for counted paste and cancels a delayed paste after focus changes', async () => {
  const bridge = new VimClipboard(vi.fn())
  const paste = vi.spyOn(Vim, 'multiSelectHandleKey').mockReturnValue(true)
  const inputState = { keyBuffer: ['2'] }
  const cm = { state: { vim: { inputState } } }
  const editor = { cm, state: EditorState.create(), hasFocus: true, contentDOM: {} }
  const key = { key: 'P', target: editor.contentDOM } as KeyboardEvent
  const view = editor as unknown as EditorView
  vi.mocked(readClipboard).mockResolvedValue('外部\r\n')
  expect(bridge.keydown(key, view)).toBe(true)
  await vi.waitFor(() => expect(paste).toHaveBeenCalledOnce())
  const register = Vim.getRegisterController().unnamedRegister
  expect(register.toString()).toBe('外部\n')
  expect(register.linewise).toBe(true)
  expect(bridge.keydown(key, view)).toBe(true)
  editor.hasFocus = false
  await vi.waitFor(() => expect(readClipboard).toHaveBeenCalledTimes(2))
  expect(paste).toHaveBeenCalledOnce()
})

test.each(['😀', '𠮷', '語'])('Vim p inserts after the entire character %s', character => {
  let line = character + 'ABC'
  const cm = {
    state: {},
    curOp: {},
    getOption: () => false,
    getCursor: () => ({ line: 0, ch: 0 }),
    setCursor: () => {},
    getLine: () => line,
    operation: (run: () => void) => run(),
    replaceRange(text: string, pos: { ch: number }) {
      line = line.slice(0, pos.ch) + text + line.slice(pos.ch)
    },
    getSelection: () => '',
    somethingSelected: () => false,
    firstLine: () => 0,
    lastLine: () => 0,
  }
  const register = Vim.getRegisterController().unnamedRegister
  register.setText('X')
  try {
    Vim.handleKey(cm as unknown as Parameters<typeof Vim.handleKey>[0], 'p', 'user')
    expect(line).toBe(character + 'XABC')
  } finally {
    register.clear()
  }
})
