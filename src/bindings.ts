export const shortcuts = {
  explorer: { label: 'エクスプローラー', group: '', keys: 'Space e', scope: 'normal' },
  files: { label: 'ファイル検索', group: 'ファイル', keys: 'Space f f', scope: 'normal' },
  recent: { label: '最近開いたファイル', group: 'ファイル', keys: 'Space f r', scope: 'normal' },
  grep: { label: 'フォルダ内の文字列検索', group: '検索', keys: 'Space s g', scope: 'normal' },
  close: { label: 'タブを閉じる', group: 'バッファ', keys: 'Space b d', scope: 'normal' },
  horizontal: { label: '上下に分割', group: 'ウィンドウ', keys: 'Space w s', scope: 'normal' },
  vertical: { label: '左右に分割', group: 'ウィンドウ', keys: 'Space w v', scope: 'normal' },
  previous: { label: '前のタブ', group: '', keys: 'Shift+H', scope: 'normal' },
  next: { label: '次のタブ', group: '', keys: 'Shift+L', scope: 'normal' },
  left: { label: '左のペインへ', group: '', keys: 'Ctrl+H', scope: 'normal' },
  right: { label: '右のペインへ', group: '', keys: 'Ctrl+L', scope: 'normal' },
  down: { label: '下のペインへ', group: '', keys: 'Ctrl+J', scope: 'normal' },
  up: { label: '上のペインへ', group: '', keys: 'Ctrl+K', scope: 'normal' },
  save: { label: '保存', group: '', keys: 'Ctrl+S', scope: 'global' },
  palette: { label: 'コマンドパレット', group: '', keys: 'Ctrl+Shift+P', scope: 'global' },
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
    if (!normalized) throw new Error(`${descriptor.label}のキーを確認してください`)
    if (normalized !== descriptor.keys) result[id] = normalized
  }
  const compiled = compileBindings(result)
  for (const [index, item] of compiled.entries()) {
    const first = item.sequence[0]
    if (globalReserved.has(first) || item.scope === 'global' && (item.sequence.length !== 1 || !/^(?:Ctrl|Alt|Meta)\+/.test(first))) {
      throw new Error(`${item.label}には別の修飾キー付きショートカットを指定してください`)
    }
    for (const other of compiled.slice(index + 1)) {
      if (item.sequence.every((key, i) => key === other.sequence[i])
        || other.sequence.every((key, i) => key === item.sequence[i])) {
        throw new Error(`${item.label}と${other.label}のキーが重複しています`)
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
  if (!chord) throw new Error('表示・非表示には Ctrl、Alt、Cmd / Win のいずれかを含む同時押しを指定してください')
  const macAlias = mac && chord.includes('Meta+') && !chord.includes('Ctrl+')
    ? normalizeWindowShortcut(chord.replace('Meta+', 'Ctrl+')) : null
  const conflict = compileBindings(bindings).find(item => item.sequence[0] === chord
    || item.scope === 'global' && item.sequence[0] === macAlias)
  if (conflict || globalReserved.has(chord)) {
    throw new Error(`${conflict?.label ?? 'すでに使われているアプリ内ショートカット'}とキーが重複しています`)
  }
  return chord
}

export const matching = (bindings: ShortcutMap, prefix: string[]) =>
  bindings.filter(binding => prefix.every((key, index) => binding.sequence[index] === key))

export const exCommands = {
  write: { label: '保存の Ex コマンド', command: ':w' },
  quit: { label: '閉じる Ex コマンド', command: ':q' },
  writeQuit: { label: '保存して閉じる Ex コマンド', command: ':wq' },
  forceQuit: { label: '破棄して閉じる Ex コマンド', command: ':q!' },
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
      throw new Error(`${entry.label}には重複しない名前を指定してください（例 :memo）`)
    }
    aliases[id] = alias
    reserved.add(alias)
  }
  return aliases
}
