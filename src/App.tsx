import { t, setLocale, localizeError } from './i18n'
import { redo, undo } from '@codemirror/commands'
import { openSearchPanel } from '@codemirror/search'
import { EditorView } from '@codemirror/view'
import { listen, TauriEvent } from '@tauri-apps/api/event'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { Moon, PanelLeft, Pin, Plus, Sun, X } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import logo from '../assets/logo.svg'
import { keyboardChord, validateInsertEscape, validateBindings, validateExAliases, validateWindowShortcut } from './bindings'
import type { Shortcut } from './bindings'
import { KeyboardGuide, ShortcutSettings, useKeyboardGuide } from './KeyboardGuide'
import { EditorPane } from './EditorPane'
import { composing, Workspace } from './editor'
import type { ExAction, Tab } from './editor'
import { languageNames } from './languages'
import { choosePaths, classifyPaths, desktop, encodingNames, fileName, isDescendant, native, nativeError, readClipboard, readFile, writeClipboard, writeFile } from './native'
import type { Encoding, Ending, Opened, SearchHit } from './native'
import type { PickerKind } from './Picker'
import type { CreationRequest } from './Explorer'
import { cursorAnimationMaxMs, persistSettings, type Settings, scrollAnimationMaxMs, windowOpacityMin } from './settings'
import { BackupQueue, incompleteCharacter } from './session'
import type { Restore, SavedSession } from './session'
import { ConfirmDialog, MenuBar, Modal, TabStrip } from './ui'
import type { DialogSpec, MenuGroup } from './ui'
import './styles.css'

const Explorer = lazy(() => import('./Explorer'))
const Picker = lazy(() => import('./Picker'))
type Metrics = { startupMs: number | null; memoryBytes: number | null }
type OpenMetrics = { name: string; elapsedMs: number; bytes: number }
type Pane = 'primary' | 'secondary'
type Layout = {
  primary: string; secondary: string | null; pane: Pane; split: 'horizontal' | 'vertical' | null
}

const motionOptions = {
  cursor: { get title() { return t('カーソルの動き') }, get label() { return t('移動アニメーション') }, setting: 'cursorAnimationMs', max: cursorAnimationMaxMs },
  scroll: { get title() { return t('スクロールの動き') }, get label() { return t('スクロールアニメーション') }, setting: 'scrollAnimationMs', max: scrollAnimationMaxMs },
} as const

const cancelChoice = { value: 'cancel', get label() { return t('キャンセル') } }
const mac = /Mac/.test(navigator.platform)
const windows = /Win/.test(navigator.platform)
const supportsWindowOpacity = desktop && (mac || windows)
const mod = mac ? '⌘' : 'Ctrl+'

const compactWindow = window.matchMedia('(max-width: 639px)')
const isCompactWindow = () => compactWindow.matches

function subscribeCompactWindow(onChange: () => void) {
  compactWindow.addEventListener('change', onChange)
  return () => compactWindow.removeEventListener('change', onChange)
}

function StatusBar({ workspace, tab }: { workspace: Workspace; tab: Tab | undefined }) {
  const status = useSyncExternalStore(workspace.subscribeStatus, workspace.getStatus)
  return <footer className="status-bar" aria-label={t('エディタの状態')}>
    <span className="mode-chip" data-mode={status.mode}>{status.mode}</span>
    <span className="status-name" title={tab?.path ?? tab?.name}>{tab?.name}{tab?.dirty && ' ●'}{tab?.external && t(' · 外部変更')}</span>
    <span className="status-spacer" />
    {tab && <>
      <select className="status-language" aria-label={t('ファイルの種類')} value={tab.language} onChange={event => workspace.changeLanguage(tab.id, event.target.value)}>
        {languageNames.map(language => <option key={language}>{language}</option>)}
      </select>
      <select aria-label={t('文字コード')} value={tab.format.encoding}
        onChange={event => workspace.changeFormat(tab.id, { ...tab.format, encoding: event.target.value as Encoding })}>
        {Object.entries(encodingNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <select aria-label={t('改行コード')} value={tab.format.ending}
        onChange={event => workspace.changeFormat(tab.id, { ...tab.format, ending: event.target.value as Ending })}>
        <option value="lf">LF</option><option value="crlf">CRLF</option>
      </select>
    </>}
    <span className="status-position" title={t('行、列')}>{status.line}:{status.column}</span>
    <span className="status-percent">{status.percent}%</span>
  </footer>
}

export function App({ initialSettings }: { initialSettings: Settings }) {
  const [settings, setSettings] = useState(initialSettings)
  const [pinPending, setPinPending] = useState(() => desktop && settings.alwaysOnTop)
  const [notice, setNotice] = useState('')
  const [dialog, setDialog] = useState<DialogSpec | null>(null)
  const dialogResolver = useRef<((value: { choice: string; input?: string }) => void) | null>(null)
  const [workspace] = useState(() => new Workspace(settings, error => setNotice(nativeError(error).message)))
  const [layout, setLayout] = useState<Layout>(() => ({
    primary: workspace.create(), secondary: null, split: null, pane: 'primary',
  }))
  const active = layout[layout.pane] ?? layout.primary
  const tabs = useSyncExternalStore(workspace.subscribeTabs, workspace.getTabs)
  const [insertId, setInsertId] = useState<string | null>(active)
  const [root, setRoot] = useState<string | null>(null)
  const [pendingCreation, setPendingCreation] = useState<(CreationRequest & { path: string }) | null>(null)
  const [recent, setRecent] = useState<string[]>([])
  const [explorer, setExplorer] = useState(false)
  const compact = useSyncExternalStore(subscribeCompactWindow, isCompactWindow)
  const explorerVisible = explorer && !compact
  const [explorerWidth, setExplorerWidth] = useState(240)
  const [expandedWatches, setExpandedWatches] = useState<string[]>([])
  const [diskVersion, setDiskVersion] = useState(0)
  const [picker, setPicker] = useState<PickerKind | null>(null)
  const pickerFromExplorer = useRef(false)
  const [shortcutSettings, setShortcutSettings] = useState(false)
  const [motionSettings, setMotionSettings] = useState<keyof typeof motionOptions | null>(null)
  const [opacitySettings, setOpacitySettings] = useState(false)
  const [opacityPreview, setOpacityPreview] = useState<number | null>(null)
  const [opacityError, setOpacityError] = useState('')
  const opacityUpdate = useRef(Promise.resolve())
  const opacity = opacityPreview ?? settings.windowOpacity
  const motionOption = motionSettings ? motionOptions[motionSettings] : undefined
  const motionDuration = motionOption ? settings[motionOption.setting] : 0
  const [restored, setRestored] = useState(!desktop)
  const [metrics, setMetrics] = useState<Metrics | null>(null)
  const [lastOpen, setLastOpen] = useState<OpenMetrics | null>(null)
  const closing = useRef(false)
  const sessionFailed = useRef(false)
  const initialTab = useRef(layout.primary)
  const backupWarning = useRef<string | null>(null)
  const [backup] = useState(() => new BackupQueue(
    async () => {
      const warning = await native<string | null>('save_session', { session: sessionSnapshot.current() })
      if (warning && warning !== backupWarning.current) setNotice(localizeError(warning))
      backupWarning.current = warning
    },
    error => setNotice(`${t('復元用バックアップを保存できませんでした。')} ${nativeError(error).message}`),
  ))
  const sessionSnapshot = useRef<() => SavedSession>(() => { throw new Error(t('セッションを初期化しています')) })
  sessionSnapshot.current = () => {
    const ordered = workspace.getTabs()
    const data = {
      version: 1 as const, tabs: workspace.snapshot(),
      primary: Math.max(0, ordered.findIndex(item => item.id === layout.primary)),
      secondary: layout.secondary ? ordered.findIndex(item => item.id === layout.secondary) : null,
      activeSecondary: layout.pane === 'secondary', split: layout.split, root, recent, explorer, explorerWidth,
    }
    return data
  }
  const views = useRef<Partial<Record<Pane, EditorView>>>({})
  const pendingFocus = useRef<Pane | null>('primary')
  const explorerTarget = useRef<HTMLElement | null>(null)
  const focusExplorerOnMount = useRef(false)
  const explorerFocused = useRef(false)
  const registerExplorerTarget = useCallback((target: HTMLElement | null) => {
    explorerTarget.current = target
    if (target && focusExplorerOnMount.current) {
      focusExplorerOnMount.current = false
      target.focus()
    }
  }, [])
  const saving = useRef(new Set<string>())
  const pendingOpen = useRef(new Map<string, Promise<string | null>>())
  const operation = useRef(false)
  const [dropping, setDropping] = useState(false)
  const tab = tabs.find(item => item.id === active)

  function focusEditor(pane = layout.pane) {
    views.current[pane]?.focus()
  }

  function activate(id: string, insert = false) {
    pendingFocus.current = layout.pane
    setLayout(current => ({ ...current, [current.pane]: id }))
    setInsertId(insert ? id : null)
  }

  function onPaneFocus(pane: Pane, id: string, view: EditorView) {
    workspace.setActive(view, id)
    setLayout(current => current.pane === pane ? current : { ...current, pane })
  }

  function mountPane(pane: Pane, view: EditorView | null) {
    if (view) views.current[pane] = view
    else delete views.current[pane]
  }

  useLayoutEffect(() => {
    const pane = pendingFocus.current
    if (!pane) return
    const view = views.current[pane]
    const id = layout[pane]
    if (view && id) {
      pendingFocus.current = null
      workspace.setActive(view, id)
      view.focus()
    }
  }, [layout, workspace])

  useLayoutEffect(() => {
    if (compact) {
      focusExplorerOnMount.current = false
      if (explorerFocused.current) views.current[layout.pane]?.focus()
    }
  }, [compact, layout.pane])

  function newTab() { activate(workspace.create(), true) }

  function notify(error: unknown) { setNotice(nativeError(error).message) }

  useLayoutEffect(() => {
    if (!desktop || !windows) return
    const root = document.documentElement
    root.toggleAttribute('data-window-translucent', settings.windowOpacity < 100)
    root.style.setProperty('--window-opacity', String(settings.windowOpacity / 100))
  }, [settings.windowOpacity])

  function changeWindowOpacity(percent: number, restoring = false) {
    setOpacityPreview(percent)
    setOpacityError('')
    const update: Promise<void> = opacityUpdate.current.then(async () => {
      if (opacityUpdate.current !== update) return
      if (mac) await native('set_window_opacity', { percent })
      setSettings(current => current.windowOpacity === percent ? current : { ...current, windowOpacity: percent })
    }).catch(error => {
      if (restoring) {
        setSettings(current => ({ ...current, windowOpacity: 100 }))
        notify(error)
      } else if (opacityUpdate.current === update) setOpacityError(nativeError(error).message)
    }).finally(() => {
      if (opacityUpdate.current === update) setOpacityPreview(null)
    })
    opacityUpdate.current = update
  }

  function closeOpacitySettings() {
    setOpacitySettings(false)
    requestAnimationFrame(() => focusEditor())
  }

  async function changeWindowPin(pinned: boolean, restoring = false) {
    setPinPending(true)
    try {
      await native('set_window_pinned', { pinned })
      setSettings(current => current.alwaysOnTop === pinned ? current : { ...current, alwaysOnTop: pinned })
    } catch (error) {
      if (restoring) setSettings(current => ({ ...current, alwaysOnTop: false }))
      notify(error)
    } finally {
      setPinPending(false)
    }
  }

  const restoreWindowSettings = useEffectEvent(() => {
    if (settings.alwaysOnTop) void changeWindowPin(true, true)
    if (mac && settings.windowOpacity < 100) changeWindowOpacity(settings.windowOpacity, true)
    if (settings.windowShortcut) {
      void native('set_window_shortcut', { shortcut: settings.windowShortcut }).catch(notify)
    }
  })

  function toggleWindowPin() {
    if (!pinPending) void changeWindowPin(!settings.alwaysOnTop)
  }

  function ask(spec: DialogSpec) {
    if (dialogResolver.current) return Promise.resolve({ choice: 'cancel' } as { choice: string; input?: string })
    return new Promise<{ choice: string; input?: string }>(resolve => {
      dialogResolver.current = resolve
      setDialog(spec)
    })
  }

  function resolveDialog(choice: string, input?: string) {
    const resolve = dialogResolver.current
    dialogResolver.current = null
    setDialog(null)
    resolve?.({ choice, input })
  }

  function openPath(path: string): Promise<string | null> {
    const existing = workspace.getTabs().find(item => item.path === path)
    if (existing) return Promise.resolve(existing.id)
    const pending = pendingOpen.current.get(path)
    if (pending) return pending
    const task = readFile(path).then(opened => {
      setLastOpen({ name: fileName(opened.path), elapsedMs: opened.elapsedMs, bytes: opened.bytes })
      const sameFile = workspace.getTabs().find(item => item.path === opened.path)
      return sameFile?.id ?? workspace.create(opened)
    }).catch(error => {
      setNotice(`${fileName(path)} — ${nativeError(error).message}`)
      return null
    }).finally(() => pendingOpen.current.delete(path))
    pendingOpen.current.set(path, task)
    return task
  }

  function remember(path: string) {
    setRecent(current => [path, ...current.filter(item => item !== path)].slice(0, 60))
  }

  async function openEntry(path: string, line: number | null = null, axis?: NonNullable<Layout['split']>) {
    const id = await openPath(path)
    if (id) {
      if (axis) split(axis, id)
      else activate(id)
      const canonical = workspace.getBuffer(id)?.tab.path
      if (canonical) remember(canonical)
      if (line) workspace.jump(id, line)
    }
    return id
  }

  async function openPaths(paths: string[]) {
    if (!paths.length) return
    try {
      const entries = await classifyPaths(paths)
      for (const entry of entries) {
        if (entry.directory) {
          setRoot(entry.path)
          setExplorer(true)
        } else {
          await openEntry(entry.path)
        }
      }
    } catch (error) { notify(error) }
  }

  const handlePaths = useRef(openPaths)
  handlePaths.current = openPaths

  const closeRef = useRef<() => void>(() => {})
  closeRef.current = () => {
    if (closing.current) return
    if (!restored) { setNotice(t('前回のセッションを読み込んでいます')); return }
    closing.current = true
    void (async () => {
      try {
        if (sessionFailed.current) throw new Error(t('前回のバックアップを読み込めませんでした'))
        backup.mark()
        await backup.flush()
      } catch (error) {
        const answer = await ask({
          title: t('バックアップなしで終了しますか？'), message: nativeError(error).message,
          choices: [cancelChoice, { value: 'quit', label: t('終了'), danger: true }],
        })
        if (answer.choice !== 'quit') { closing.current = false; return }
      }
      try { await native('close_app') } catch (error) { closing.current = false; notify(error) }
    })()
  }

  useEffect(() => {
    if (!desktop) return
    restoreWindowSettings()
    let disposed = false
    const cleanup: (() => void)[] = []
    const subscribe = (registration: Promise<() => void>) => registration.then(stop => {
      if (disposed) stop()
      else cleanup.push(stop)
    }).catch(notify)

    void subscribe(getCurrentWebview().onDragDropEvent(event => {
      setDropping(event.payload.type === 'enter' || event.payload.type === 'over')
      if (event.payload.type === 'drop') void handlePaths.current(event.payload.paths)
    }))
    const launchListener = subscribe(listen<string[]>('launch-paths', event => void handlePaths.current(event.payload)))
    void subscribe(listen('session-close', () => closeRef.current()))
    void subscribe(listen<string>('window-shortcut-error', event => setNotice(localizeError(event.payload))))
    void native('app_ready').catch(notify)

    void (async () => {
      try {
        const { session, warning } = await native<Restore>('load_session')
        if (disposed) return
        if (warning) setNotice(localizeError(warning))
        if (session) {
          const readForRestore = (path: string | null) => path ? readFile(path).catch(() => undefined) : Promise.resolve(undefined)
          const loaded: (Opened | undefined)[] = []
          for (let i = 0; i < session.tabs.length; i += 4) {
            loaded.push(...await Promise.all(session.tabs.slice(i, i + 4).map(tab => readForRestore(tab.path))))
          }
          if (disposed) return
          const placeholder = workspace.getBuffer(initialTab.current)
          const untouched = workspace.getTabs().length === 1 && placeholder && !placeholder.tab.dirty
          const ids = session.tabs.map((tab, i) => workspace.create(loaded[i], tab))
          if (untouched && ids.length) {
            workspace.close(initialTab.current)
            const primary = ids[session.primary] ?? ids[0]
            const secondary = session.secondary !== null && session.split ? ids[session.secondary] ?? null : null
            const split = session.split === 'horizontal' || session.split === 'vertical' ? session.split : null
            const pane = session.activeSecondary && secondary ? 'secondary' : 'primary'
            pendingFocus.current = pane
            setInsertId(null)
            setLayout({ primary, secondary, pane, split: secondary ? split : null })
          }
          setRoot(current => current ?? session.root)
          setRecent(current => [...new Set([...current, ...session.recent])].slice(0, 60))
          setExplorer(current => current || session.explorer)
          setExplorerWidth(width => width === 240 ? Math.min(460, Math.max(175, session.explorerWidth)) : width)
        }
      } catch (error) {
        sessionFailed.current = true
        setNotice(`${t('前回のセッションを復元できませんでした。')} ${nativeError(error).message}`)
      } finally {
        if (!disposed) setRestored(true)
      }
      await launchListener
      if (!disposed) {
        try { await handlePaths.current(await native<string[]>('launch_paths')) }
        catch (error) { notify(error) }
      }
    })()

    return () => { disposed = true; cleanup.forEach(stop => stop()) }
  }, [workspace])

  useEffect(() => {
    if (!desktop || !restored || sessionFailed.current) return
    const unsubscribe = workspace.subscribeChanges(backup.mark)
    let disposed = false
    const cleanup: (() => void)[] = []
    for (const event of [TauriEvent.WINDOW_MOVED, TauriEvent.WINDOW_RESIZED]) {
      void listen(event, backup.mark).then(stop => { if (disposed) stop(); else cleanup.push(stop) }).catch(notify)
    }
    return () => { disposed = true; unsubscribe(); cleanup.forEach(stop => stop()); backup.cancel() }
  }, [backup, restored, workspace])

  useEffect(() => {
    if (desktop && restored && !sessionFailed.current) backup.mark()
  }, [backup, restored, root, recent, explorer, explorerWidth, layout])

  const watchKey = JSON.stringify([...new Set([root, ...expandedWatches, ...tabs.map(item => item.path)].filter(Boolean))])
  useEffect(() => {
    if (desktop) void native('watch_paths', { paths: JSON.parse(watchKey) }).catch(notify)
  }, [watchKey])

  const diskRef = useRef<(paths: string[]) => void>(() => {})
  diskRef.current = paths => {
    if (root && (!paths.length || paths.some(path => isDescendant(root, path) || isDescendant(path, root)))) {
      setDiskVersion(version => version + 1)
    }
    for (const item of workspace.getTabs()) {
      const path = item.path
      if (!path || saving.current.has(item.id) || (paths.length && !paths.some(changed => isDescendant(changed, path)))) continue
      const oldRevision = workspace.getBuffer(item.id)?.revision
      void readFile(path).then(opened => {
        const buffer = workspace.getBuffer(item.id)
        if (!buffer || buffer.tab.path !== path || buffer.revision !== oldRevision || saving.current.has(item.id)) return
        if (opened.revision === oldRevision) { workspace.markExternal(item.id, false); return }
        if (buffer.tab.dirty) {
          if (!buffer.tab.external) setNotice(`${item.name} ${t('が外部で変わりました。保存時に確認します。')}`)
          workspace.markExternal(item.id, true)
        } else workspace.reload(item.id, opened)
      }).catch(() => {
        const buffer = workspace.getBuffer(item.id)
        if (buffer?.tab.path === path && buffer.revision === oldRevision) workspace.markExternal(item.id, true)
      })
    }
  }
  useEffect(() => {
    if (!desktop) return
    let disposed = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let stop: (() => void) | undefined
    const paths = new Set<string>()
    let all = false
    const refresh = () => {
      const batch = all ? [] : [...paths]
      paths.clear()
      all = false
      diskRef.current(batch)
    }
    const windowFocus = () => { all = true; clearTimeout(timer); timer = setTimeout(refresh, 180) }
    window.addEventListener('focus', windowFocus)
    void listen<string[]>('disk-changed', event => {
      if (!event.payload.length) all = true
      for (const path of event.payload) paths.add(path)
      clearTimeout(timer)
      timer = setTimeout(refresh, 180)
    }).then(dispose => { if (disposed) dispose(); else stop = dispose }).catch(notify)
    return () => { disposed = true; stop?.(); clearTimeout(timer); window.removeEventListener('focus', windowFocus) }
  }, [])

  useEffect(() => {
    workspace.configure(settings)
    document.documentElement.dataset.theme = settings.theme
    document.documentElement.style.setProperty('--font-size', `${settings.fontSize}px`)
    document.documentElement.style.setProperty('--cursor-animation-duration', `${settings.cursorAnimationMs}ms`)
    persistSettings(settings)
  }, [settings, workspace])

  async function chooseOpen() {
    if (operation.current) return
    operation.current = true
    try { await openPaths(await choosePaths('open')) }
    catch (error) { notify(error) }
    finally { operation.current = false }
  }

  async function save(id = active, saveAs = false, automatic = false) {
    if (saving.current.has(id)) return false
    const buffer = workspace.getBuffer(id)
    if (!buffer || automatic && (!buffer.tab.path || !buffer.tab.dirty || buffer.tab.external)) return false
    saving.current.add(id)
    try {
      const path = saveAs || !buffer.tab.path
        ? (await choosePaths('save', buffer.tab.path ? buffer.tab.name : `${buffer.tab.name}.txt`))[0]
        : buffer.tab.path
      if (!path) return false
      if (workspace.getTabs().some(item => item.id !== id && item.path === path)) {
        setNotice(t('保存先は別のタブで開かれています'))
        return false
      }
      const { format } = buffer.tab
      const saved = buffer.state.doc
      const text = saved.toString()
      const invalid = incompleteCharacter(text)
      if (invalid >= 0) {
        const line = saved.lineAt(invalid)
        setNotice(`${buffer.tab.name} (${line.number}:${invalid - line.from + 1}) — ${t('不完全な文字があります。該当の文字を入力し直してから保存してください。')}`)
        return false
      }
      const expected = path === buffer.tab.path ? buffer.revision : null
      let revision: string
      try {
        revision = await writeFile(path, text, format, expected)
      } catch (error) {
        const conflict = nativeError(error)
        if (conflict.kind !== 'conflict') throw error
        if (automatic) {
          workspace.markExternal(id, true)
          setNotice(`${buffer.tab.name} ${t('が外部で変わりました。手動で保存してください。')}`)
          return false
        }
        const answer = await ask({
          title: conflict.revision ? t('外部の変更を上書きしますか？') : t('削除されたファイルを作り直しますか？'),
          message: path,
          choices: [cancelChoice, { value: 'overwrite', label: t('保存する'), danger: true }],
        })
        if (answer.choice !== 'overwrite') return false
        revision = await writeFile(path, text, format, conflict.revision ?? null)
      }
      workspace.markSaved(id, path, revision, saved, format)
      remember(path)
      return !workspace.getBuffer(id)?.tab.dirty
    } catch (error) {
      notify(error)
      return false
    } finally {
      saving.current.delete(id)
      if (!automatic) workspace.getView()?.focus()
    }
  }

  const automaticSave = useRef<(id: string) => Promise<boolean>>(async () => false)
  automaticSave.current = id => save(id, false, true)
  useEffect(() => {
    if (!desktop || !restored || !settings.autoSave) return
    let timer: ReturnType<typeof setTimeout> | undefined
    function schedule() {
      if (timer !== undefined) clearTimeout(timer)
      if (!workspace.getTabs().some(tab => tab.path && tab.dirty && !tab.external)) return
      timer = setTimeout(() => {
        if (closing.current) return
        for (const tab of workspace.getTabs()) {
          if (tab.path && tab.dirty && !tab.external) void automaticSave.current(tab.id)
        }
      }, 1200)
    }
    const unsubscribe = workspace.subscribeChanges(schedule)
    schedule()
    return () => { clearTimeout(timer); unsubscribe() }
  }, [restored, settings.autoSave, workspace])

  async function close(id = active, force = false) {
    const buffer = workspace.getBuffer(id)
    if (!buffer || saving.current.has(id)) return
    if (buffer.tab.dirty && !force) {
      const answer = await ask({
        title: t('変更を保存しますか？'),
        message: buffer.tab.name,
        choices: [cancelChoice, { value: 'discard', label: t('破棄'), danger: true },
          { value: 'save', label: t('保存'), primary: true }],
      })
      if (answer.choice === 'cancel' || (answer.choice === 'save' && !(await save(id)))) return
    }
    const list = workspace.getTabs()
    const index = list.findIndex(item => item.id === id)
    const next = list[index + 1] ?? list[index - 1]
    workspace.close(id)
    const replacement = next?.id ?? workspace.create()
    if (!next) setInsertId(replacement)
    pendingFocus.current = layout.pane
    setLayout(current => ({
      ...current, primary: current.primary === id ? replacement : current.primary,
      secondary: current.secondary === id ? replacement : current.secondary,
    }))
  }

  function onEx(action: ExAction, id: string) {
    if (action === 'save') void save(id)
    if (action === 'close') void close(id)
    if (action === 'discard') void close(id, true)
    if (action === 'saveClose') void save(id).then(saved => { if (saved) void close(id) })
  }

  function withView(run: (view: EditorView) => void) {
    const view = workspace.getView()
    if (!view) return
    view.focus()
    run(view)
  }

  useEffect(() => {
    const reset = workspace.clipboard.preferSystem
    window.addEventListener('blur', reset)
    document.addEventListener('copy', reset)
    document.addEventListener('cut', reset)
    return () => {
      window.removeEventListener('blur', reset)
      document.removeEventListener('copy', reset)
      document.removeEventListener('cut', reset)
    }
  }, [workspace])

  async function clipboard(kind: 'copy' | 'cut' | 'paste') {
    const view = workspace.getView()
    if (!view) return
    const state = view.state
    try {
      if (kind === 'paste') {
        const text = await readClipboard()
        if (view.state === state) view.dispatch(state.replaceSelection(text.replace(/\r\n?/g, '\n')))
      } else {
        const text = state.selection.ranges.map(range => state.sliceDoc(range.from, range.to)).join('\n')
        if (!text) return
        await writeClipboard(text)
        workspace.clipboard.preferSystem()
        if (kind === 'cut' && view.state === state) view.dispatch(state.replaceSelection(''))
      }
      view.focus()
    } catch (error) { notify(error) }
  }

  function toggleTheme() { setSettings(current => ({ ...current, theme: current.theme === 'dark' ? 'light' : 'dark' })) }
  function closeMotionSettings() {
    setMotionSettings(null)
    requestAnimationFrame(() => focusEditor())
  }

  function font(delta: number) {
    setSettings(current => ({ ...current, fontSize: Math.max(9, Math.min(36, current.fontSize + delta)) }))
  }

  async function chooseFolder(focusTree = true) {
    if (operation.current) return null
    operation.current = true
    try {
      const path = (await choosePaths('folder'))[0]
      if (path) {
        if (focusTree && !isCompactWindow()) {
          if (explorer && path === root && explorerTarget.current) explorerTarget.current.focus()
          else focusExplorerOnMount.current = true
        }
        setRoot(path)
        setExplorer(true)
      }
      return path ?? null
    } catch (error) { notify(error); return null }
    finally { operation.current = false }
  }

  async function chooseExplorerFolder(creation?: CreationRequest) {
    const path = await chooseFolder()
    if (path && creation) setPendingCreation({ ...creation, path })
  }

  function clearMissingRoot(path: string) {
    if (root !== path) return
    if (document.activeElement?.closest('.explorer')) focusExplorerOnMount.current = true
    setRoot(current => current === path ? null : current)
  }

  function toggleExplorer() {
    if (compact) {
      setNotice(t('ウィンドウを広げるとエクスプローラーを表示できます。'))
      return
    }
    focusExplorerOnMount.current = !explorer
    setExplorer(!explorer)
    if (explorer) focusEditor()
  }

  async function showPicker(kind: PickerKind, fromExplorer = false) {
    if ((kind === 'files' || kind === 'grep') && !root && !(await chooseFolder(false))) return
    pickerFromExplorer.current = fromExplorer
    setPicker(kind)
  }

  function split(axis: NonNullable<Layout['split']>, id?: string) {
    const alternative = tabs.find(item => item.id !== active)?.id
    pendingFocus.current = 'secondary'
    setLayout(current => ({ ...current, split: axis, secondary: id ?? current.secondary ?? alternative ?? current.primary, pane: 'secondary' }))
    setInsertId(null)
  }

  function closeSplit() {
    pendingFocus.current = 'primary'
    setLayout({ primary: active, secondary: null, split: null, pane: 'primary' })
  }

  function moveTab(delta: number) {
    const i = tabs.findIndex(item => item.id === active)
    const next = tabs[(i + tabs.length + delta) % tabs.length]
    if (next) activate(next.id)
  }

  function pane(direction: 'left' | 'right' | 'up' | 'down') {
    if (direction === 'left' && explorerVisible && (layout.split !== 'vertical' || layout.pane === 'primary')) {
      if (explorerTarget.current) explorerTarget.current.focus()
      else focusExplorerOnMount.current = true
      return
    }
    const horizontal = direction === 'up' || direction === 'down'
    if (layout.split !== (horizontal ? 'horizontal' : 'vertical')) return
    focusEditor(direction === 'left' || direction === 'up' ? 'primary' : 'secondary')
  }

  function runShortcut(id: Shortcut, origin: 'editor' | 'explorer' = 'editor') {
    if (id === 'right' && origin === 'explorer') {
      focusEditor(layout.split === 'vertical' ? 'primary' : layout.pane)
      return
    }
    const actions: Record<Shortcut, () => void> = {
      explorer: toggleExplorer, files: () => void showPicker('files'), recent: () => void showPicker('recent'),
      grep: () => void showPicker('grep'), close: () => void close(),
      horizontal: () => split('horizontal'), vertical: () => split('vertical'),
      previous: () => moveTab(-1), next: () => moveTab(1),
      left: () => pane('left'), right: () => pane('right'), up: () => pane('up'), down: () => pane('down'),
      save: () => void save(), palette: () => void showPicker('commands'),
    }
    actions[id]()
  }

  const keys = useKeyboardGuide(settings.bindings, settings.vim, runShortcut)
  const cancelGuide = useRef(keys.cancel)
  cancelGuide.current = keys.cancel
  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (!(event.target instanceof Element) || !event.target.closest('.which-key')) cancelGuide.current()
    }
    function focus(event: FocusEvent) {
      const target = event.target instanceof Element ? event.target : null
      explorerFocused.current = Boolean(target?.closest('.explorer'))
      if (!target?.closest('.editor-host, .which-key')) cancelGuide.current()
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', focus)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', focus)
      cancelGuide.current()
    }
  }, [])

  function movePath(oldPath: string, newPath: string) {
    workspace.relocate(oldPath, newPath)
    setRecent(current => current.map(path => isDescendant(oldPath, path) ? newPath + path.slice(oldPath.length) : path))
  }

  const menu: MenuGroup[] = [
    { title: t('ファイル'), items: [
      { label: t('新規ファイル'), shortcut: `${mod}N`, run: newTab },
      { label: t('開く…'), shortcut: `${mod}O`, run: () => void chooseOpen() },
      { label: t('フォルダを開く…'), run: () => void chooseFolder() },
      { label: t('最近開いたファイル'), run: () => void showPicker('recent') },
      { label: t('保存'), shortcut: keys.bindings.find(item => item.id === 'save')?.sequence.join(' '), run: () => void save() },
      { label: t('名前を付けて保存…'), shortcut: `${mod}Shift+S`, run: () => void save(active, true) },
      { label: t('タブを閉じる'), shortcut: 'Ctrl+W', run: () => void close() },
    ] },
    { title: t('編集'), items: [
      { label: t('元に戻す'), shortcut: `${mod}Z`, run: () => withView(undo) },
      { label: t('やり直す'), shortcut: `${mod}Shift+Z`, run: () => withView(redo) },
      { label: t('切り取り'), shortcut: `${mod}X`, run: () => void clipboard('cut') },
      { label: t('コピー'), shortcut: `${mod}C`, run: () => void clipboard('copy') },
      { label: t('貼り付け'), shortcut: `${mod}V`, run: () => void clipboard('paste') },
      { label: t('検索・置換'), shortcut: `${mod}F`, run: () => withView(openSearchPanel) },
      { label: t('ファイル検索'), run: () => void showPicker('files') },
      { label: t('フォルダ内の文字列検索'), run: () => void showPicker('grep') },
    ] },
    { title: t('表示'), items: [
      { label: settings.locale === 'ja' ? 'Language · English' : '言語 · 日本語', run: () => {
        const locale = settings.locale === 'ja' ? 'en' : 'ja'
        setLocale(locale)
        setSettings(current => ({ ...current, locale }))
        focusEditor()
      } },
      { label: t('エクスプローラー'), checked: explorerVisible, run: toggleExplorer },
      ...(desktop ? [{ label: t('常に手前に表示'), checked: settings.alwaysOnTop, disabled: pinPending, run: toggleWindowPin }] : []),
      ...(supportsWindowOpacity ? [{ label: t('ウィンドウの不透明度…'), run: () => {
        setOpacityError('')
        setOpacitySettings(true)
      } }] : []),
      { label: t('上下に分割'), run: () => split('horizontal') },
      { label: t('左右に分割'), run: () => split('vertical') },
      ...(layout.split ? [{ label: t('分割を解除'), run: closeSplit }] : []),
      { label: t('コマンドパレット'), shortcut: keys.bindings.find(item => item.id === 'palette')?.sequence.join(' '), run: () => void showPicker('commands') },
      { label: t('パフォーマンス…'), run: () => void native<Metrics>('app_metrics').then(setMetrics).catch(notify) },
      { label: t('既存ファイルを自動保存'), checked: settings.autoSave, run: () => setSettings(current => ({ ...current, autoSave: !current.autoSave })) },
      { label: t('キーバインド設定…'), run: () => setShortcutSettings(true) },
      { label: t('カーソルの動き…'), run: () => setMotionSettings('cursor') },
      { label: t('スクロールの動き…'), run: () => setMotionSettings('scroll') },
      { label: t('ダークテーマ'), checked: settings.theme === 'dark', run: toggleTheme },
      { label: t('折り返し'), checked: settings.wrap, run: () => setSettings(current => ({ ...current, wrap: !current.wrap })) },
      ...(['absolute', 'relative', 'off'] as const).map((numbers, index) => ({
        label: [t('行番号'), t('相対行番号'), t('行番号を非表示')][index], checked: settings.numbers === numbers,
        run: () => setSettings(current => ({ ...current, numbers })),
      })),
      { label: t('文字を拡大'), shortcut: `${mod}+`, run: () => font(1) },
      { label: t('文字を縮小'), shortcut: `${mod}−`, run: () => font(-1) },
      { label: t('Vim操作'), checked: settings.vim, run: () => {
        setSettings(current => ({ ...current, vim: !current.vim }))
        workspace.getView()?.focus()
      } },
    ] },
  ]

  const keyHandler = useRef<(event: KeyboardEvent) => void>(() => {})
  keyHandler.current = event => {
    const inEditor = event.target instanceof Element && event.target.closest('.editor-host')
    if (composing(event) || inEditor && workspace.getView()?.compositionStarted || event.defaultPrevented
      || dialogResolver.current || picker || shortcutSettings || motionSettings || opacitySettings || metrics || closing.current) return
    const chord = keyboardChord(event)
    const global = keys.bindings.find(binding => binding.scope === 'global' && (
      binding.sequence[0] === chord || mac && binding.sequence[0] === keyboardChord(event, true)))
    if (global) {
      event.preventDefault()
      event.stopPropagation()
      runShortcut(global.id)
      return
    }
    if (event.target instanceof Element && event.target.closest('.explorer') && keys.keydown(event)) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if ((!event.ctrlKey && !event.metaKey) || event.altKey) return
    const key = event.key.toLowerCase()
    const action = ({
      n: newTab, o: () => void chooseOpen(), w: () => void close(), s: event.shiftKey ? () => void save(active, true) : undefined,
      f: () => withView(openSearchPanel), '+': () => font(1), '=': () => font(1), '-': () => font(-1),
    } as Record<string, (() => void) | undefined>)[key]
    if (action) { event.preventDefault(); event.stopPropagation(); action() }
  }
  useEffect(() => {
    const handler = (event: KeyboardEvent) => keyHandler.current(event)
    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)
  }, [])

  return <main className="app" data-compact={compact ? true : undefined}>
    <header className="toolbar select-none">
      {!compact && <button className="icon-button" type="button" aria-label={t('エクスプローラー')} title={t('エクスプローラー')} aria-pressed={explorerVisible} onClick={toggleExplorer}><PanelLeft size={16} /></button>}
      <div className="brand"><img src={logo} alt="" /><strong>LazyFusen</strong></div>
      <MenuBar groups={menu} />
      <span className="toolbar-spacer" />
      {desktop && <button className="icon-button" type="button" aria-label={t('常に手前に表示')}
        title={settings.alwaysOnTop ? t('前面固定を解除') : t('常に手前に表示')}
        aria-pressed={settings.alwaysOnTop} disabled={pinPending} onClick={toggleWindowPin}><Pin size={15} /></button>}
      <button className="icon-button theme-button" type="button" title={t('テーマを切り替え')} aria-label={t('テーマを切り替え')} onClick={toggleTheme}>
        {settings.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
      </button>
    </header>
    <div className="tab-row select-none">
      <TabStrip tabs={tabs} active={active} select={activate} close={id => void close(id)} reorder={(id, target) => workspace.reorder(id, target)} />
      <button className="icon-button new-tab" type="button" title={t('新規タブ')} aria-label={t('新規タブ')} onClick={newTab}><Plus size={17} /></button>
    </div>
    <div className="work-area">
      {explorer && <Suspense fallback={null}>
        <Explorer key={root} visible={explorerVisible} root={root} activePath={tab?.path} hidden={settings.hidden} diskVersion={diskVersion}
          width={explorerWidth} onFocusTarget={registerExplorerTarget} onWatch={setExpandedWatches} onError={notify} ask={ask}
          pendingCreation={pendingCreation?.path === root ? pendingCreation : undefined}
          onCreationStarted={() => setPendingCreation(null)} onRootUnavailable={clearMissingRoot}
          onOpenFolder={creation => void chooseExplorerFolder(creation)} onOpenFile={(path, axis) => void openEntry(path, null, axis)}
          onFind={() => void showPicker('files', true)}
          onClose={toggleExplorer} onToggleHidden={() => setSettings(current => ({ ...current, hidden: !current.hidden }))}
          onWidth={width => setExplorerWidth(Math.round(Math.min(460, Math.max(175, Math.min(window.innerWidth - 240, width)))))}
          onMove={movePath} />
      </Suspense>}
      <div className="editor-panes" data-split={layout.split ?? undefined}>
        {(['primary', 'secondary'] as const).map(paneId => {
          const id = layout[paneId]
          if (!id) return null
          return <section className="editor-pane" key={paneId} data-active-pane={layout.pane === paneId}
            aria-label={paneId === 'primary' ? t('メインペイン') : t('分割ペイン')}>
            {layout.split && <div className="pane-label">
              <span>{tabs.find(item => item.id === id)?.name}</span>
              {paneId === 'secondary' && <button type="button" className="icon-button" title={t('分割を解除')}
                aria-label={t('分割を解除')} onClick={closeSplit}><X size={13} /></button>}
            </div>}
            <EditorPane id={id} workspace={workspace} activate={view => onPaneFocus(paneId, id, view)}
              onEx={action => onEx(action, id)} autoInsert={layout.pane === paneId && insertId === id}
              onMount={view => mountPane(paneId, view)} onEditorKey={(event, view) => keys.keydown(event, view) || workspace.clipboard.keydown(event, view)} />
          </section>
        })}
        {keys.guide && <KeyboardGuide bindings={keys.guideBindings} prefix={keys.guide.prefix} select={keys.select} />}
        {dropping && <div className="drop-target">{t('ドロップして開く')}</div>}
      </div>
    </div>
    <StatusBar tab={tab} workspace={workspace} />
    {notice && <div className="notice" role="status"><span>{notice}</span>
      <button className="icon-button" type="button" aria-label={t('通知を閉じる')} onClick={() => setNotice('')}><X size={15} /></button>
    </div>}
    {picker && <Suspense fallback={null}>
      <Picker kind={picker} root={root} recent={recent} hidden={settings.hidden}
        commands={menu.flatMap(group => group.items).filter(item => item.label !== t('コマンドパレット'))}
        onOpen={(hit: SearchHit) => void openEntry(hit.path, hit.line)}
        onClose={accepted => {
          const fromExplorer = pickerFromExplorer.current
          pickerFromExplorer.current = false
          setPicker(null)
          if (fromExplorer) {
            if (!accepted) requestAnimationFrame(() => {
              if (explorerTarget.current) explorerTarget.current.focus()
              else focusEditor()
            })
          } else requestAnimationFrame(() => focusEditor())
        }} />
    </Suspense>}
    {metrics && <Modal title={t('パフォーマンス')} cancel={() => setMetrics(null)}>
      <div className="dialog-body">
        <h2>{t('パフォーマンス')}</h2>
        <dl className="metrics">
          <dt>{t('起動からエディタ準備')}</dt><dd>{metrics.startupMs === null ? t('計測中') : `${metrics.startupMs.toFixed(1)} ms`}</dd>
          <dt>{t('アプリ本体のメモリ')}</dt><dd>{metrics.memoryBytes === null ? t('取得できません') : `${(metrics.memoryBytes / 1024 / 1024).toFixed(1)} MiB`}</dd>
          <dt>{t('最後に開いたファイルの読み込み')}</dt><dd>{lastOpen ? `${lastOpen.elapsedMs.toFixed(1)} ms` : t('ファイルを開いてください')}</dd>
          {lastOpen && <><dt>{lastOpen.name}</dt><dd>{lastOpen.bytes.toLocaleString()} B</dd></>}
        </dl>
        <div className="dialog-actions"><button type="button" onClick={() => setMetrics(null)}>{t('閉じる')}</button></div>
      </div>
    </Modal>}
    {motionOption && <Modal title={motionOption.title} cancel={closeMotionSettings}>
      <div className="dialog-body">
        <h2>{motionOption.title}</h2>
        <div className="range-settings">
          <label htmlFor={motionOption.setting}>{motionOption.label}</label>
          <output htmlFor={motionOption.setting}>{motionDuration ? `${motionDuration} ms` : t('オフ')}</output>
          <input id={motionOption.setting} type="range" min={0} max={motionOption.max} step={10} data-autofocus
            value={motionDuration}
            aria-valuetext={motionDuration ? `${motionDuration} ${t('ミリ秒')}` : t('オフ')}
            onChange={event => setSettings(current => ({ ...current, [motionOption.setting]: event.target.valueAsNumber }))} />
        </div>
        <div className="dialog-actions"><button className="primary" type="button" onClick={closeMotionSettings}>{t('閉じる')}</button></div>
      </div>
    </Modal>}
    {opacitySettings && <Modal title={t('ウィンドウの不透明度')} cancel={closeOpacitySettings}>
      <div className="dialog-body">
        <h2>{t('ウィンドウの不透明度')}</h2>
        <div className="range-settings">
          <label htmlFor="window-opacity">{t('不透明度')}</label>
          <output htmlFor="window-opacity">{opacity}%</output>
          <input id="window-opacity" type="range" min={windowOpacityMin} max={100} step={1} data-autofocus
            value={opacity} aria-valuetext={`${opacity}%`}
            onChange={event => changeWindowOpacity(event.target.valueAsNumber)} />
        </div>
        {opacityError && <p className="field-error" role="alert">{opacityError}</p>}
        <div className="dialog-actions">
          <button type="button" onClick={() => changeWindowOpacity(100)}>{t('100%に戻す')}</button>
          <button className="primary" type="button" onClick={closeOpacitySettings}>{t('閉じる')}</button>
        </div>
      </div>
    </Modal>}
    {shortcutSettings && <ShortcutSettings insertEscape={settings.insertEscape} overrides={settings.bindings} aliases={settings.exAliases}
      windowShortcut={desktop ? settings.windowShortcut : undefined}
      save={async (values, commands, shortcut, escapeKeys) => {
        const insertEscape = validateInsertEscape(escapeKeys)
        const bindings = validateBindings(values)
        const exAliases = validateExAliases(commands)
        const windowShortcut = desktop ? validateWindowShortcut(shortcut, bindings, mac) : settings.windowShortcut
        if (desktop) await native('set_window_shortcut', { shortcut: windowShortcut }).catch(error => {
          throw new Error(nativeError(error).message)
        })
        keys.cancel()
        setSettings(current => ({ ...current, bindings, exAliases, insertEscape, windowShortcut }))
        setShortcutSettings(false)
        requestAnimationFrame(() => focusEditor())
      }}
      cancel={() => { setShortcutSettings(false); requestAnimationFrame(() => focusEditor()) }} />}
    {dialog && <ConfirmDialog spec={dialog} resolve={resolveDialog} />}
  </main>
}
