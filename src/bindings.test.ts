import { expect, test } from 'vitest'
import { compileBindings, matching, normalizeBinding, validateBindings, validateExAliases } from './bindings'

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
