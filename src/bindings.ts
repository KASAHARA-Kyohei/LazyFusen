import { locale, t } from './i18n'
export function validateInsertEscape(value: string) {
  const keys = value.trim()
  if (keys && !/^[a-zA-Z0-9]{2}$/.test(keys)) {
    throw new Error(t('NORMALに戻るキーは半角英数字2文字で指定してください。'))
  }
  return keys
}

export const shortcuts = {
  explorer: { get label() { return t('エクスプローラー') }, group: '', keys: 'Space e', scope: 'normal' },
  files: { get label() { return t('ファイル検索') }, get group() { return t('ファイル') }, keys: 'Space f f', scope: 'normal' },
  recent: { get label() { return t('最近開いたファイル') }, get group() { return t('ファイル') }, keys: 'Space f r', scope: 'normal' },
  grep: { get label() { return t('フォルダ内の文字列検索') }, get group() { return t('検索') }, keys: 'Space s g', scope: 'normal' },
  close: { get label() { return t('タブを閉じる') }, get group() { return t('バッファ') }, keys: 'Space b d', scope: 'normal' },
  horizontal: { get label() { return t('上下に分割') }, get group() { return t('ウィンドウ') }, keys: 'Space w s', scope: 'normal' },
  vertical: { get label() { return t('左右に分割') }, get group() { return t('ウィンドウ') }, keys: 'Space w v', scope: 'normal' },
  previous: { get label() { return t('前のタブ') }, group: '', keys: 'Shift+H', scope: 'normal' },
  next: { get label() { return t('次のタブ') }, group: '', keys: 'Shift+L', scope: 'normal' },
  left: { get label() { return t('左のペインへ') }, group: '', keys: 'Ctrl+H', scope: 'normal' },
  right: { get label() { return t('右のペインへ') }, group: '', keys: 'Ctrl+L', scope: 'normal' },
  down: { get label() { return t('下のペインへ') }, group: '', keys: 'Ctrl+J', scope: 'normal' },
  up: { get label() { return t('上のペインへ') }, group: '', keys: 'Ctrl+K', scope: 'normal' },
  save: { get label() { return t('保存') }, group: '', keys: 'Ctrl+S', scope: 'global' },
  palette: { get label() { return t('コマンドパレット') }, group: '', keys: 'Ctrl+Shift+P', scope: 'global' },
} as const

export type Shortcut = keyof typeof shortcuts
export type Bindings = Partial<Record<Shortcut, string>>
const entries = Object.entries(shortcuts) as [Shortcut, (typeof shortcuts)[Shortcut]][]
const keyNames: Record<string, string> = { space: 'Space', tab: 'Tab', enter: 'Enter', arrowup: 'ArrowUp',
  arrowdown: 'ArrowDown', arrowleft: 'ArrowLeft', arrowright: 'ArrowRight' }
const globalReserved = new Set(['Ctrl+N', 'Ctrl+O', 'Ctrl+W', 'Ctrl+F', 'Ctrl+Shift+S',
  'Meta+N', 'Meta+O', 'Meta+W', 'Meta+F', 'Meta+Shift+S'])

export function normalizeBinding(value: string): string | null {
  const pieces = value.trim().split(/\s+/)
  if (pieces.length > 4) return null
  const normalized: string[] = []
  for (const chord of pieces) {
    const parts = chord.toLowerCase().split('+')
    const key = parts.pop() ?? ''
    const name = keyNames[key] ?? (/^(?:[a-z0-9]|f(?:[1-9]|1[0-2]))$/.test(key) ? key : '')
    const modifiers = ['ctrl', 'alt', 'shift', 'meta'].filter(modifier => parts.includes(modifier))
    if (!name || modifiers.length !== parts.length) return null
    normalized.push([...modifiers.map(modifier => modifier[0].toUpperCase() + modifier.slice(1)),
      name.length === 1 && modifiers.length ? name.toUpperCase() : name].join('+'))
  }
  return normalized.join(' ')
}

export function compileBindings(overrides: Bindings) {
  return entries.map(([id, item]) => ({
    id, ...item, sequence: (overrides[id] || item.keys).split(' '),
  }))
}

export function validateBindings(input: Bindings) {
  const result: Bindings = {}
  for (const [id, descriptor] of entries) {
    const value = input[id]?.trim()
    if (!value) continue
    const normalized = normalizeBinding(value)
    if (!normalized) throw new Error(locale === 'en' ? `Check the shortcut for ${descriptor.label}.` : `${descriptor.label}のキーを確認してください`)
    if (normalized !== descriptor.keys) result[id] = normalized
  }
  const compiled = compileBindings(result)
  for (const [index, item] of compiled.entries()) {
    const first = item.sequence[0]
    if (globalReserved.has(first) || item.scope === 'global' && (item.sequence.length !== 1 || !/^(?:Ctrl|Alt|Meta)\+/.test(first))) {
      throw new Error(locale === 'en' ? `Choose another modified shortcut for ${item.label}.` : `${item.label}には別の修飾キー付きショートカットを指定してください`)
    }
    for (const other of compiled.slice(index + 1)) {
      if (item.sequence.every((key, i) => key === other.sequence[i])
        || other.sequence.every((key, i) => key === item.sequence[i])) {
        throw new Error(locale === 'en' ? `${item.label} conflicts with ${other.label}.` : `${item.label}と${other.label}のキーが重複しています`)
      }
    }
  }
  return result
}

export type ShortcutMap = ReturnType<typeof compileBindings>

export function keyboardChord(event: KeyboardEvent, mapMeta = false) {
  const key = event.key === ' ' ? 'Space' : event.key.length === 1 ? event.key.toLowerCase() : event.key
  const chord = normalizeBinding([
    event.ctrlKey || event.metaKey && mapMeta ? 'Ctrl' : '',
    event.altKey ? 'Alt' : '', event.shiftKey ? 'Shift' : '',
    event.metaKey && !mapMeta ? 'Meta' : '', key,
  ].filter(Boolean).join('+'))
  return chord ?? event.key
}

export const defaultWindowShortcut = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform)
  ? 'Alt+Shift+Meta+M' : 'Ctrl+Alt+Shift+M'

const windowModifierNames: Record<string, string> = {
  control: 'Ctrl', option: 'Alt', command: 'Meta', cmd: 'Meta', win: 'Meta', super: 'Meta',
}

export function normalizeWindowShortcut(value: string) {
  const canonical = value.trim().split(/\s*\+\s*/).map(part => windowModifierNames[part.toLowerCase()] ?? part).join('+')
  const chord = normalizeBinding(canonical)
  return chord && !chord.includes(' ') && /(?:Ctrl|Alt|Meta)\+/.test(chord) ? chord : null
}

export function windowShortcutFromKey(event: KeyboardEvent) {
  const key = event.code.replace(/^(?:Key|Digit)(?=[A-Z0-9]$)/, '')
  return normalizeWindowShortcut([
    event.ctrlKey ? 'Ctrl' : '', event.altKey ? 'Alt' : '', event.shiftKey ? 'Shift' : '',
    event.metaKey ? 'Meta' : '', key,
  ].filter(Boolean).join('+'))
}

export function validateWindowShortcut(value: string, bindings: Bindings, mac: boolean) {
  if (!value.trim()) return null
  const chord = normalizeWindowShortcut(value)
  if (!chord) throw new Error(t('表示・非表示には Ctrl、Alt、Cmd / Win のいずれかを含む同時押しを指定してください'))
  const macAlias = mac && chord.includes('Meta+') && !chord.includes('Ctrl+')
    ? normalizeWindowShortcut(chord.replace('Meta+', 'Ctrl+')) : null
  const conflict = compileBindings(bindings).find(item => item.sequence[0] === chord
    || item.scope === 'global' && item.sequence[0] === macAlias)
  if (conflict || globalReserved.has(chord)) {
    throw new Error(locale === 'en' ? `${conflict?.label ?? 'An existing shortcut'} conflicts with this key.` : `${conflict?.label ?? t('すでに使われているアプリ内ショートカット')}とキーが重複しています`)
  }
  return chord
}

export const matching = (bindings: ShortcutMap, prefix: string[]) =>
  bindings.filter(binding => prefix.every((key, index) => binding.sequence[index] === key))

export const exCommands = {
  write: { get label() { return t('保存の Ex コマンド') }, command: ':w' },
  quit: { get label() { return t('閉じる Ex コマンド') }, command: ':q' },
  writeQuit: { get label() { return t('保存して閉じる Ex コマンド') }, command: ':wq' },
  forceQuit: { get label() { return t('破棄して閉じる Ex コマンド') }, command: ':q!' },
} as const

export type ExAliases = Partial<Record<keyof typeof exCommands, string>>
export const exEntries = Object.entries(exCommands) as [keyof typeof exCommands, (typeof exCommands)[keyof typeof exCommands]][]

export function validateExAliases(input: ExAliases) {
  const reserved = new Set([':w', ':write', ':q', ':quit', ':wq', ':q!'])
  const aliases: ExAliases = {}
  for (const [id, entry] of exEntries) {
    const alias = input[id]?.trim().toLowerCase()
    if (!alias) continue
    if (!/^:[a-z][a-z0-9_]{1,23}$/.test(alias) || reserved.has(alias)) {
      throw new Error(locale === 'en' ? `Choose a unique alias for ${entry.label} (e.g. :memo).` : `${entry.label}には重複しない名前を指定してください（例 :memo）`)
    }
    aliases[id] = alias
    reserved.add(alias)
  }
  return aliases
}
