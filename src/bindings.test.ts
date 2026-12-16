import { expect, test } from 'vitest'
import { compileBindings, validateInsertEscape, matching, normalizeBinding, validateBindings, validateExAliases, validateWindowShortcut } from './bindings'

test('resolves WhichKey prefixes and rapid paths from the same configured map', () => {
  const bindings = compileBindings(validateBindings({ grep: 'space f g', previous: 'shift+a' }))
  expect(matching(bindings, ['Space', 'f']).map(item => item.id)).toEqual(['files', 'recent', 'grep'])
  expect(matching(bindings, ['Space', 'f', 'g'])[0].id).toBe('grep')
  expect(normalizeBinding(' shift+Ctrl+p ')).toBe('Ctrl+Shift+P')
})

test('rejects shadowed commands and unmodified global typing keys', () => {
  expect(() => validateBindings({ explorer: 'Space f' })).toThrow('重複')
  expect(() => validateBindings({ palette: 'a' })).toThrow('修飾')
  expect(() => validateBindings({ save: 'Ctrl+O' })).toThrow('修飾')
})

test('keeps the standard Ex commands available while adding aliases', () => {
  expect(validateExAliases({ write: ' :Memo ' })).toEqual({ write: ':memo' })
  expect(() => validateExAliases({ write: ':memo', quit: ':memo' })).toThrow('重複')
  expect(() => validateExAliases({ forceQuit: ':w' })).toThrow('重複')
})

test('validates a single global window shortcut and protects existing commands', () => {
  expect(validateWindowShortcut('Cmd + Option + Shift + m', {}, true)).toBe('Alt+Shift+Meta+M')
  expect(validateWindowShortcut('', {}, false)).toBeNull()
  expect(() => validateWindowShortcut('Shift+M', {}, false)).toThrow('同時押し')
  expect(() => validateWindowShortcut('Ctrl+M Ctrl+N', {}, false)).toThrow('同時押し')
  expect(() => validateWindowShortcut('Cmd+S', {}, true)).toThrow('保存')
  expect(() => validateWindowShortcut('Ctrl+Alt+M', { palette: 'Ctrl+Alt+M' }, false)).toThrow('コマンドパレット')
})

test('allows an optional two-key insert escape without accepting Vim commands', () => {
  for (const keys of ['', 'jj', 'jk', 'X2']) expect(validateInsertEscape(' ' + keys + ' ')).toBe(keys)
  for (const keys of ['j', 'jjj', 'j k', 'ＪＪ', '<Esc>']) expect(() => validateInsertEscape(keys)).toThrow()
})
