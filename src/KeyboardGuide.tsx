import { t } from './i18n'
import { useCallback, useRef, useState } from 'react'
import { getCM } from '@replit/codemirror-vim'
import type { EditorView } from '@codemirror/view'
import { compileBindings, defaultWindowShortcut, exEntries, keyboardChord, matching, windowShortcutFromKey } from './bindings'
import type { Bindings, ExAliases, Shortcut, ShortcutMap } from './bindings'
import { Modal } from './ui'

type Origin = 'editor' | 'explorer'
type Guide = { prefix: string[]; origin: Origin }

export function useKeyboardGuide(overrides: Bindings, enabled: boolean, run: (shortcut: Shortcut, origin: Origin) => void) {
  const bindings = compileBindings(overrides)
  const [guide, setGuide] = useState<Guide | null>(null)
  const pending = useRef<Guide | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const cancel = useCallback(() => {
    pending.current = null
    clearTimeout(timer.current)
    clearTimeout(timeout.current)
    setGuide(null)
  }, [])

  function keysFor(origin: Origin) {
    return bindings.filter(item => item.scope === 'normal' && (origin === 'editor' || item.id === 'right'))
  }

  function show(next: Guide, delay: number) {
    pending.current = next
    clearTimeout(timer.current)
    clearTimeout(timeout.current)
    if (delay === 0) setGuide(next)
    else timer.current = setTimeout(() => setGuide(next), delay)
    timeout.current = setTimeout(cancel, 2800)
  }

  function keydown(event: KeyboardEvent, view?: EditorView) {
    if (!enabled || ['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return false
    const origin = view ? 'editor' : 'explorer'
    if (pending.current && pending.current.origin !== origin) cancel()
    const current = pending.current
    if (view) {
      const cm = getCM(view)
      const mode = cm?.state.vim
      if (!mode || mode.insertMode || mode.visualMode || cm?.state.dialog || view.compositionStarted) return false
      const { keyBuffer, operator, prefixRepeat } = mode.inputState
      if (!current && (keyBuffer.length || operator || prefixRepeat.length)) return false
    }
    if (event.key === 'Escape' && current) { cancel(); return true }
    if (current && event.repeat) return true
    const next = [...(current?.prefix ?? []), keyboardChord(event)]
    const [candidate] = matching(keysFor(origin), next)
    if (!candidate) {
      if (current) cancel()
      return Boolean(current)
    }
    if (candidate.sequence.length === next.length) {
      cancel()
      run(candidate.id, origin)
      return true
    }
    show({ prefix: next, origin }, guide ? 0 : current ? 160 : 260)
    return true
  }

  function select(sequence: string[], id?: Shortcut) {
    const origin = guide?.origin ?? 'editor'
    cancel()
    if (id) run(id, origin)
    else show({ prefix: sequence, origin }, 0)
  }

  return { bindings, cancel, guide, guideBindings: guide ? keysFor(guide.origin) : [], keydown, select }
}

export function KeyboardGuide({ bindings, prefix, select }: {
  bindings: ShortcutMap; prefix: string[]; select: (sequence: string[], id?: Shortcut) => void
}) {
  const candidates = matching(bindings, prefix)
  const available = new Map<string, { label: string; id?: Shortcut }>()
  for (const item of candidates) {
    const key = item.sequence[prefix.length]
    if (!key) continue
    const id = item.sequence.length === prefix.length + 1 ? item.id : undefined
    available.set(key, { label: id ? item.label : item.group || t('コマンド'), id })
  }
  if (!available.size) return null
  return <aside className="which-key select-none" aria-label={t('キーガイド')}>
    <div className="which-heading"><span>{t('キーガイド')}</span><kbd>{prefix.join(' › ')}</kbd></div>
    <div className="which-options">
      {[...available].map(([key, item]) => <button type="button" key={key}
        onMouseDown={event => event.preventDefault()} onClick={() => select([...prefix, key], item.id)}>
        <kbd>{key}</kbd><span>{item.label}</span>{!item.id && <span className="guide-arrow">›</span>}
      </button>)}
    </div>
    <div className="which-close"><kbd>Esc</kbd> {t('閉じる')}</div>
  </aside>
}

export function ShortcutSettings({ overrides, aliases, windowShortcut, insertEscape, save, cancel }: {
  overrides: Bindings; aliases: ExAliases; insertEscape: string; windowShortcut?: string | null
  save: (values: Bindings, commands: ExAliases, shortcut: string, escapeKeys: string) => Promise<void>; cancel: () => void
}) {
  const [values, setValues] = useState(overrides)
  const [commands, setCommands] = useState(aliases)
  const [escapeKeys, setEscapeKeys] = useState(insertEscape)
  const [shortcut, setShortcut] = useState(windowShortcut ?? '')
  const [recording, setRecording] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  return <Modal title={t('キーバインド設定')} className="settings-modal" cancel={() => { if (!saving) cancel() }}>
    <form className="dialog-body" onSubmit={async event => {
      event.preventDefault()
      if (saving) return
      setError('')
      setSaving(true)
      try { await save(values, commands, shortcut, escapeKeys) }
      catch (problem) { setError(problem instanceof Error ? problem.message : String(problem)) }
      finally { setSaving(false) }
    }}>
      <h2>{t('キーバインド設定')}</h2>
      {windowShortcut !== undefined && <div className="window-shortcut-field">
        <label>{t('表示・非表示（グローバル）')}
          <input spellCheck={false} placeholder={t('無効')} value={shortcut} disabled={saving}
            onChange={event => setShortcut(event.target.value)} />
        </label>
        <button type="button" aria-pressed={recording} disabled={saving} onClick={() => setRecording(current => !current)}
          onBlur={() => setRecording(false)} onKeyDown={event => {
            if (!recording || event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) return
            event.preventDefault()
            event.stopPropagation()
            if (event.key === 'Escape') { setRecording(false); return }
            if (event.nativeEvent.isComposing) return
            const next = windowShortcutFromKey(event.nativeEvent)
            if (next) {
              setShortcut(next)
              setRecording(false)
            }
          }}>{recording ? t('同時押しを入力…') : t('キーを記録')}</button>
        <p>{t('他のアプリの使用中にも使えます。空欄で無効になります。')}</p>
      </div>}
      <p>{t('連続入力は空白、同時押しは + で区切ります。例は Space f f または Ctrl+S です。')}</p>
      <div className="shortcut-fields">
        <label>{t('NORMALに戻る（半角英数字2文字、空欄で無効）')}
          <input spellCheck={false} autoCapitalize="off" disabled={saving} placeholder="jj" value={escapeKeys}
            onChange={event => setEscapeKeys(event.target.value)} />
        </label>
        {compileBindings({}).map(binding => <label key={binding.id}>{binding.label}
          <input spellCheck={false} disabled={saving} placeholder={binding.keys} value={values[binding.id] ?? ''}
            onChange={event => setValues(current => ({ ...current, [binding.id]: event.target.value }))} />
        </label>)}
        {exEntries.map(([id, item]) => <label key={id}>{item.label}
          <input spellCheck={false} disabled={saving} placeholder={item.command} value={commands[id] ?? ''}
            onChange={event => setCommands(current => ({ ...current, [id]: event.target.value }))} />
        </label>)}
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" disabled={saving} onClick={() => { setValues({}); setCommands({}); setEscapeKeys(''); setShortcut(defaultWindowShortcut); setError('') }}>{t('既定に戻す')}</button>
        <button type="button" disabled={saving} onClick={cancel}>{t('キャンセル')}</button>
        <button className="primary" type="submit" disabled={saving}>{t('適用')}</button>
      </div>
    </form>
  </Modal>
}
