import { useCallback, useMemo, useRef, useState } from 'react'
import { getCM } from '@replit/codemirror-vim'
import type { EditorView } from '@codemirror/view'
import { compileBindings, exEntries, keyboardChord, matching } from './bindings'
import type { Bindings, ExAliases, Shortcut, ShortcutMap } from './bindings'
import { Modal } from './ui'

type Origin = 'editor' | 'explorer'
type Guide = { prefix: string[]; origin: Origin }

export function useKeyboardGuide(overrides: Bindings, enabled: boolean, run: (shortcut: Shortcut, origin: Origin) => void) {
  const bindings = useMemo(() => compileBindings(overrides), [overrides])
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
