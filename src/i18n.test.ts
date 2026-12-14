import { afterEach, expect, test } from 'vitest'
import { compileBindings } from './bindings'
import { localizeError, setLocale, systemLocale } from './i18n'

afterEach(() => setLocale('ja'))

test('chooses Japanese for Japanese locales and English otherwise', () => {
  expect(['ja', 'ja-JP', 'en-US', 'fr'].map(systemLocale)).toEqual(['ja', 'ja', 'en', 'en'])
})

test('updates shortcut labels and preserves native error details across switches', () => {
  const label = () => compileBindings({}).find(item => item.id === 'save')?.label
  const message = 'フォルダが見つかりません。開き直してください。 /資料/$&'
  setLocale('en')
  expect(label()).toBe('Save')
  expect(localizeError(message)).toBe('Folder not found. Reopen it. /資料/$&')
  setLocale('ja')
  expect(label()).toBe('保存')
  expect(localizeError(message)).toBe(message)
})
