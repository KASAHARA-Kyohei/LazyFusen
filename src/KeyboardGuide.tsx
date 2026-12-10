import { useCallback, useMemo, useRef, useState } from 'react'
import { getCM } from '@replit/codemirror-vim'
import type { EditorView } from '@codemirror/view'
import { compileBindings, exEntries, keyboardChord, matching } from './bindings'
import type { Bindings, ExAliases, Shortcut, ShortcutMap } from './bindings'
import { Modal } from './ui'

export function useKeyboardGuide(overrides: Bindings, enabled: boolean, run: (shortcut: Shortcut) => void) {
  const bindings = useMemo(() => compileBindings(overrides), [overrides])
  const [guide, setGuide] = useState<string[]>([])
  const prefix = useRef<string[]>([])
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const cancel = useCallback(() => {
    prefix.current = []
    clearTimeout(timer.current)
    clearTimeout(timeout.current)
    setGuide(current => current.length ? [] : current)
  }, [])
  function keydown(event: KeyboardEvent, view: EditorView) {
    const cm = getCM(view)
    const mode = cm?.state.vim
    if (!enabled || !mode || mode.insertMode || mode.visualMode || cm?.state.dialog
      || view.compositionStarted) return false
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return false
    const pending = prefix.current.length > 0
    if (event.key === 'Escape' && pending) { cancel(); return true }
    if (!pending && (mode.inputState.keyBuffer.length || mode.inputState.operator || mode.inputState.prefixRepeat.length)) return false
    if (pending && event.repeat) return true
    const next = [...prefix.current, keyboardChord(event)]
    const candidates = matching(bindings.filter(item => item.scope === 'normal'), next)
    if (!candidates.length) {
      if (pending) cancel()
      return pending
    }
    if (candidates[0].sequence.length === next.length) {
      cancel()
      run(candidates[0].id)
      return true
    }
    prefix.current = next
    clearTimeout(timer.current)
    clearTimeout(timeout.current)
    if (guide.length) setGuide(next)
    else timer.current = setTimeout(() => setGuide(next), pending ? 160 : 260)
    timeout.current = setTimeout(cancel, 2800)
    return true
  }
  function select(sequence: string[], id?: Shortcut) {
    cancel()
    if (id) { run(id); return }
    prefix.current = sequence
    setGuide(sequence)
    timeout.current = setTimeout(cancel, 2800)
  }
  return { bindings, cancel, guide, keydown, select }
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
    available.set(key, { label: id ? item.label : item.group || 'コマンド', id })
  }
  if (!available.size) return null
  return <aside className="which-key select-none" aria-label="キーガイド">
    <div className="which-heading"><span>キーガイド</span><kbd>{prefix.join(' › ')}</kbd></div>
    <div className="which-options">
      {[...available].map(([key, item]) => <button type="button" key={key}
        onMouseDown={event => event.preventDefault()} onClick={() => select([...prefix, key], item.id)}>
        <kbd>{key}</kbd><span>{item.label}</span>{!item.id && <span className="guide-arrow">›</span>}
      </button>)}
    </div>
    <div className="which-close"><kbd>Esc</kbd> 閉じる</div>
  </aside>
}

export function ShortcutSettings({ overrides, aliases, save, cancel }: {
  overrides: Bindings; aliases: ExAliases; save: (values: Bindings, commands: ExAliases) => void; cancel: () => void
}) {
  const [values, setValues] = useState(overrides)
  const [commands, setCommands] = useState(aliases)
  const [error, setError] = useState('')
  return <Modal title="キーバインド設定" className="settings-modal" cancel={cancel}>
    <form className="dialog-body" onSubmit={event => {
      event.preventDefault()
      try { save(values, commands) } catch (problem) { setError(problem instanceof Error ? problem.message : String(problem)) }
    }}>
      <h2>キーバインド設定</h2>
      <p>連続入力は空白、同時押しは + で区切ります。例は Space f f または Ctrl+S です。</p>
      <div className="shortcut-fields">
        {compileBindings({}).map(binding => <label key={binding.id}>{binding.label}
          <input spellCheck={false} placeholder={binding.keys} value={values[binding.id] ?? ''}
            onChange={event => setValues(current => ({ ...current, [binding.id]: event.target.value }))} />
        </label>)}
        {exEntries.map(([id, item]) => <label key={id}>{item.label}
          <input spellCheck={false} placeholder={item.command} value={commands[id] ?? ''}
            onChange={event => setCommands(current => ({ ...current, [id]: event.target.value }))} />
        </label>)}
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" onClick={() => { setValues({}); setCommands({}); setError('') }}>既定に戻す</button>
        <button type="button" onClick={cancel}>キャンセル</button>
        <button className="primary" type="submit">適用</button>
      </div>
    </form>
  </Modal>
}
