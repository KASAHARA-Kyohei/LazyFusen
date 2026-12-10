import { redo, undo } from '@codemirror/commands'
import { openSearchPanel } from '@codemirror/search'
import { EditorView } from '@codemirror/view'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { Moon, Plus, Sun, X } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import logo from '../assets/logo.svg'
import { EditorPane } from './EditorPane'
import { composing, Workspace } from './editor'
import type { ExAction, Tab } from './editor'
import { languageNames } from './languages'
import { choosePaths, desktop, encodingNames, fileName, native, nativeError, readFile, writeFile } from './native'
import type { Encoding, Ending } from './native'
import { persistSettings, readSettings } from './settings'
import { ConfirmDialog, MenuBar, TabStrip } from './ui'
import type { DialogSpec, MenuGroup } from './ui'
import './styles.css'

const cancelChoice = { value: 'cancel', label: 'キャンセル' }
const mac = /Mac/.test(navigator.platform)
const mod = mac ? '⌘' : 'Ctrl+'

function StatusBar({ workspace, tab }: { workspace: Workspace; tab: Tab | undefined }) {
  const status = useSyncExternalStore(workspace.subscribeStatus, workspace.getStatus)
  return <footer className="status-bar" aria-label="エディタの状態">
    <span className="mode-chip" data-mode={status.mode}>{status.mode}</span>
    <span className="status-name" title={tab?.path ?? tab?.name}>{tab?.name}{tab?.dirty && ' ●'}</span>
    <span className="status-spacer" />
    {tab && <>
      <select aria-label="ファイルの種類" value={tab.language} onChange={event => workspace.changeLanguage(tab.id, event.target.value)}>
        {languageNames.map(language => <option key={language}>{language}</option>)}
      </select>
      <select aria-label="文字コード" value={tab.format.encoding}
        onChange={event => workspace.changeFormat(tab.id, { ...tab.format, encoding: event.target.value as Encoding })}>
        {Object.entries(encodingNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <select aria-label="改行コード" value={tab.format.ending}
        onChange={event => workspace.changeFormat(tab.id, { ...tab.format, ending: event.target.value as Ending })}>
        <option value="lf">LF</option><option value="crlf">CRLF</option>
      </select>
    </>}
    <span className="status-position" title="行、列">{status.line}:{status.column}</span>
    <span className="status-percent">{status.percent}%</span>
  </footer>
}

export function App() {
  const [settings, setSettings] = useState(readSettings)
  const [notice, setNotice] = useState('')
  const [dialog, setDialog] = useState<DialogSpec | null>(null)
  const dialogResolver = useRef<((value: { choice: string; input?: string }) => void) | null>(null)
  const [workspace] = useState(() => new Workspace(settings, error => setNotice(nativeError(error).message)))
  const [active, setActive] = useState<string>(() => workspace.create())
  const tabs = useSyncExternalStore(workspace.subscribeTabs, workspace.getTabs)
  const [insertId, setInsertId] = useState<string | null>(active)
  const [focused, setFocused] = useState<EditorView | null>(null)
  const saving = useRef(new Set<string>())
  const pendingOpen = useRef(new Map<string, Promise<string | null>>())
  const operation = useRef(false)
  const [dropping, setDropping] = useState(false)
  const tab = tabs.find(item => item.id === active)

  function activate(id: string, insert = false) {
    setActive(id)
    setInsertId(insert ? id : null)
    if (id === active) focused?.focus()
  }

  function newTab() { activate(workspace.create(), true) }

  function notify(error: unknown) { setNotice(nativeError(error).message) }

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
      const sameFile = workspace.getTabs().find(item => item.path === opened.path)
      return sameFile?.id ?? workspace.create(opened)
    }).catch(error => {
      setNotice(`${fileName(path)} — ${nativeError(error).message}`)
      return null
    }).finally(() => pendingOpen.current.delete(path))
    pendingOpen.current.set(path, task)
    return task
  }

  async function openPaths(paths: string[]) {
    // One at a time preserves the order selected in the native dialog.
    let last: string | null = null
    for (const path of paths) last = await openPath(path) ?? last
    if (last) activate(last)
  }

  const handlePaths = useRef(openPaths)
  handlePaths.current = openPaths

  useEffect(() => {
    if (!desktop) return
    let disposed = false
    let unlisten: (() => void) | undefined
    void getCurrentWebview().onDragDropEvent(event => {
      setDropping(event.payload.type === 'enter' || event.payload.type === 'over')
      if (event.payload.type === 'drop') void handlePaths.current(event.payload.paths)
    }).then(stop => { if (disposed) stop(); else unlisten = stop }).catch(notify)
    void native<string[]>('launch_paths').then(paths => {
      if (!disposed && paths.length) return handlePaths.current(paths)
    }).catch(notify)
    return () => { disposed = true; unlisten?.() }
  }, [])

  useEffect(() => {
    if (focused) {
      workspace.setActive(focused, active)
      focused.focus()
    }
  }, [active, focused, workspace])

  useEffect(() => {
    workspace.configure(settings)
    document.documentElement.dataset.theme = settings.theme
    document.documentElement.style.setProperty('--font-size', `${settings.fontSize}px`)
    persistSettings(settings)
  }, [settings, workspace])

  async function chooseOpen() {
    if (operation.current) return
    operation.current = true
    try { await openPaths(await choosePaths('open')) }
    catch (error) { notify(error) }
    finally { operation.current = false }
  }

  async function save(id = active, saveAs = false) {
    if (saving.current.has(id)) return false
    const buffer = workspace.getBuffer(id)
    if (!buffer) return false
    saving.current.add(id)
    try {
      const path = saveAs || !buffer.tab.path
        ? (await choosePaths('save', buffer.tab.path ? buffer.tab.name : `${buffer.tab.name}.txt`))[0]
        : buffer.tab.path
      if (!path) return false
      if (workspace.getTabs().some(item => item.id !== id && item.path === path)) {
        setNotice('保存先は別のタブで開かれています')
        return false
      }
      const { format } = buffer.tab
      const saved = buffer.state.doc
      const text = saved.toString()
      const expected = path === buffer.tab.path ? buffer.revision : null
      let revision: string
      try {
        revision = await writeFile(path, text, format, expected)
      } catch (error) {
        const conflict = nativeError(error)
        if (conflict.kind !== 'conflict') throw error
        const answer = await ask({
          title: conflict.revision ? '外部の変更を上書きしますか？' : '削除されたファイルを作り直しますか？',
          message: path,
          choices: [cancelChoice, { value: 'overwrite', label: '保存する', danger: true }],
        })
        if (answer.choice !== 'overwrite') return false
        revision = await writeFile(path, text, format, conflict.revision ?? null)
      }
      workspace.markSaved(id, path, revision, saved, format)
      return !workspace.getBuffer(id)?.tab.dirty
    } catch (error) {
      notify(error)
      return false
    } finally {
      saving.current.delete(id)
      workspace.getView()?.focus()
    }
  }

  async function close(id = active, force = false) {
    const buffer = workspace.getBuffer(id)
    if (!buffer || saving.current.has(id)) return
    if (buffer.tab.dirty && !force) {
      const answer = await ask({
        title: '変更を保存しますか？',
        message: buffer.tab.name,
        choices: [cancelChoice, { value: 'discard', label: '破棄', danger: true },
          { value: 'save', label: '保存', primary: true }],
      })
      if (answer.choice === 'cancel' || (answer.choice === 'save' && !(await save(id)))) return
    }
    const list = workspace.getTabs()
    const index = list.findIndex(item => item.id === id)
    const next = list[index + 1] ?? list[index - 1]
    workspace.close(id)
    if (id === workspace.getActive() || id === active) {
      if (next) activate(next.id)
      else newTab()
    }
  }

  function onEx(action: ExAction) {
    if (action === 'save') void save()
    if (action === 'close') void close()
    if (action === 'discard') void close(active, true)
    if (action === 'saveClose') void save().then(saved => { if (saved) void close(active) })
  }

  function withView(run: (view: EditorView) => void) {
    const view = workspace.getView()
    if (!view) return
    view.focus()
    run(view)
  }

  async function clipboard(kind: 'copy' | 'cut' | 'paste') {
    const view = workspace.getView()
    if (!view) return
    const state = view.state
    try {
      if (kind === 'paste') {
        const text = desktop ? await native<string>('clipboard_read') : await navigator.clipboard.readText()
        if (view.state === state) view.dispatch(state.replaceSelection(text.replace(/\r\n?/g, '\n')))
      } else {
        const text = state.selection.ranges.map(range => state.sliceDoc(range.from, range.to)).join('\n')
        if (!text) return
        if (desktop) await native('clipboard_write', { text })
        else await navigator.clipboard.writeText(text)
        if (kind === 'cut' && view.state === state) view.dispatch(state.replaceSelection(''))
      }
      view.focus()
    } catch (error) { notify(error) }
  }

  function toggleTheme() { setSettings(current => ({ ...current, theme: current.theme === 'dark' ? 'light' : 'dark' })) }
  function font(delta: number) {
    setSettings(current => ({ ...current, fontSize: Math.max(9, Math.min(36, current.fontSize + delta)) }))
  }

  const menu: MenuGroup[] = [
    { title: 'ファイル', items: [
      { label: '新規ファイル', shortcut: `${mod}N`, run: newTab },
      { label: '開く…', shortcut: `${mod}O`, run: () => void chooseOpen() },
      { label: '保存', shortcut: `${mod}S`, run: () => void save() },
      { label: '名前を付けて保存…', shortcut: `${mod}Shift+S`, run: () => void save(active, true) },
      { label: 'タブを閉じる', shortcut: `${mod}W`, run: () => void close() },
    ] },
    { title: '編集', items: [
      { label: '元に戻す', shortcut: `${mod}Z`, run: () => withView(undo) },
      { label: 'やり直す', shortcut: `${mod}Shift+Z`, run: () => withView(redo) },
      { label: '切り取り', shortcut: `${mod}X`, run: () => void clipboard('cut') },
      { label: 'コピー', shortcut: `${mod}C`, run: () => void clipboard('copy') },
      { label: '貼り付け', shortcut: `${mod}V`, run: () => void clipboard('paste') },
      { label: '検索・置換', shortcut: `${mod}F`, run: () => withView(openSearchPanel) },
    ] },
    { title: '表示', items: [
      { label: 'ダークテーマ', checked: settings.theme === 'dark', run: toggleTheme },
      { label: '折り返し', checked: settings.wrap, run: () => setSettings(current => ({ ...current, wrap: !current.wrap })) },
      ...(['absolute', 'relative', 'off'] as const).map((numbers, index) => ({
        label: ['行番号', '相対行番号', '行番号を非表示'][index], checked: settings.numbers === numbers,
        run: () => setSettings(current => ({ ...current, numbers })),
      })),
      { label: '文字を拡大', shortcut: `${mod}+`, run: () => font(1) },
      { label: '文字を縮小', shortcut: `${mod}−`, run: () => font(-1) },
      { label: 'Vim操作', checked: settings.vim, run: () => {
        setSettings(current => ({ ...current, vim: !current.vim }))
        workspace.getView()?.focus()
      } },
    ] },
  ]

  const keyHandler = useRef<(event: KeyboardEvent) => void>(() => {})
  keyHandler.current = event => {
    if (composing(event) || event.defaultPrevented || dialogResolver.current
      || (!event.ctrlKey && !event.metaKey) || event.altKey) return
    const key = event.key.toLowerCase()
    const action = ({
      n: newTab, o: () => void chooseOpen(), w: () => void close(), s: () => void save(active, event.shiftKey),
      f: () => withView(openSearchPanel), '+': () => font(1), '=': () => font(1), '-': () => font(-1),
    } as Record<string, (() => void) | undefined>)[key]
    if (action) { event.preventDefault(); event.stopPropagation(); action() }
  }
  useEffect(() => {
    const handler = (event: KeyboardEvent) => keyHandler.current(event)
    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)
  }, [])

  return <main className="app">
    <header className="toolbar select-none">
      <div className="brand"><img src={logo} alt="" /><strong>LazyFusen</strong></div>
      <MenuBar groups={menu} />
      <span className="toolbar-spacer" />
      <button className="icon-button theme-button" type="button" title="テーマを切り替え" aria-label="テーマを切り替え" onClick={toggleTheme}>
        {settings.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
      </button>
    </header>
    <div className="tab-row select-none">
      <TabStrip tabs={tabs} active={active} select={activate} close={id => void close(id)} reorder={(id, target) => workspace.reorder(id, target)} />
      <button className="icon-button new-tab" type="button" title="新規タブ" aria-label="新規タブ" onClick={newTab}><Plus size={17} /></button>
    </div>
    <div className="work-area">
      <EditorPane id={active} workspace={workspace} activate={view => { workspace.setActive(view, active); setFocused(view) }}
        onEx={onEx} autoInsert={insertId === active} />
      {dropping && <div className="drop-target">ドロップしてファイルを開く</div>}
    </div>
    <StatusBar tab={tab} workspace={workspace} />
    {notice && <div className="notice" role="status"><span>{notice}</span>
      <button className="icon-button" type="button" aria-label="通知を閉じる" onClick={() => setNotice('')}><X size={15} /></button>
    </div>}
    {dialog && <ConfirmDialog spec={dialog} resolve={resolveDialog} />}
  </main>
}
