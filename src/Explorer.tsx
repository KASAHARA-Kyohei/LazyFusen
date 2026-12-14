import { t } from './i18n'
import { ChevronDown, ChevronRight, CircleHelp, FileCode2, FileJson2, FileText, Folder, FolderOpen, FolderSearch, Plus, RefreshCw, X } from 'lucide-react'
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { composing } from './editor'
import { detectLanguage } from './languages'
import { editEntry, fileName, isDescendant, listDirectory, nativeError, parentPaths, relativePath, writeClipboard } from './native'
import type { Entry } from './native'
import { treeActionByKey, treeBindings } from './treeBindings'
import type { DialogSpec } from './ui'

type Row = Entry & { depth: number; parent: string }
type Split = 'horizontal' | 'vertical'
export type CreationRequest = { action: 'create' | 'directory'; initial?: string }
type FileAction = CreationRequest['action'] | 'rename' | 'basename' | 'trash' | 'copy' | 'move' | 'paste'
type ExplorerProps = {
  visible: boolean; root: string | null; activePath?: string | null; hidden: boolean; diskVersion: number; width: number
  pendingCreation?: CreationRequest
  onCreationStarted: () => void
  onRootUnavailable: (path: string) => void
  onOpenFolder: (creation?: CreationRequest) => void; onOpenFile: (path: string, split?: Split) => void; onFind: () => void
  onClose: () => void; onToggleHidden: () => void; onFocusTarget: (target: HTMLElement | null) => void
  onWatch: (paths: string[]) => void; onMove: (source: string, target: string) => void
  onWidth: (width: number) => void; onError: (error: unknown) => void
  ask: (spec: DialogSpec) => Promise<{ choice: string; input?: string }>
}

const cancel = { value: 'cancel', get label() { return t('キャンセル') } }
const keyLabels: Record<string, string> = { ArrowDown: '↓', ArrowUp: '↑', ArrowLeft: '←', ArrowRight: '→', ContextMenu: 'Menu' }

function icon(entry: Entry, expanded: boolean) {
  if (entry.directory) return expanded ? <FolderOpen size={15} className="folder-icon" /> : <Folder size={15} className="folder-icon" />
  if (detectLanguage(entry.name) === 'JSON') return <FileJson2 size={14} className="code-icon" />
  if (detectLanguage(entry.name) !== 'Plain Text') return <FileCode2 size={14} className="code-icon" />
  return <FileText size={14} />
}

function stemLength(row: Row) {
  const dot = row.name.lastIndexOf('.')
  return !row.directory && dot > 0 ? dot : row.name.length
}

function copyName(row: Row) {
  const length = stemLength(row)
  return `${row.name.slice(0, length)} ${t('のコピー')}${row.name.slice(length)}`
}

function expandParents(expanded: string[], root: string, path: string) {
  const parents = parentPaths(root, path).filter(parent => !expanded.includes(parent))
  return parents.length ? [...expanded, ...parents] : expanded
}

export default function Explorer({ visible, root, activePath, hidden, diskVersion, width, pendingCreation, onCreationStarted,
  onRootUnavailable, onOpenFolder, onOpenFile, onFind,
  onClose, onToggleHidden, onFocusTarget, onWatch, onMove, onWidth, onError, ask }: ExplorerProps) {
  const [children, setChildren] = useState<Record<string, Entry[]>>({})
  const [expanded, setExpanded] = useState<string[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; row?: Row } | null>(null)
  const [clip, setClip] = useState<{ row: Row; cut: boolean } | null>(null)
  const [loading, setLoading] = useState(false)
  const [reloadCount, setReloadCount] = useState(0)
  const [focusRequest, setFocusRequest] = useState<{ path: string | null } | null>(null)
  const focusAfterLoad = useRef<{ path: string | null } | null>(null)
  const busy = useRef(false)
  const tree = useRef<HTMLDivElement>(null)
  const start = useRef<HTMLButtonElement>(null)
  const contextMenu = useRef<HTMLDivElement>(null)
  const byPath = useRef(new Map<string, HTMLButtonElement>())
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError

  useLayoutEffect(() => {
    if (!visible) return
    onFocusTarget(tree.current ?? start.current)
    return () => onFocusTarget(null)
  }, [onFocusTarget, visible])

  function reload() { setReloadCount(version => version + 1) }

  const rootUnavailable = useEffectEvent(onRootUnavailable)

  useEffect(() => {
    if (!visible || !root) return
    let disposed = false
    setLoading(true)
    const paths = [root, ...expanded]
    void Promise.allSettled(paths.map(path => listDirectory(path, hidden))).then(listed => {
      if (disposed) return
      const next: Record<string, Entry[]> = {}
      const absent: string[] = []
      for (const [index, result] of listed.entries()) {
        if (result.status === 'fulfilled') next[paths[index]] = result.value
        else if (index === 0) {
          if (nativeError(result.reason).kind === 'directory-unavailable') rootUnavailable(root)
          onErrorRef.current(result.reason)
        } else absent.push(paths[index])
      }
      const focused = document.activeElement
      const focusedPath = focused instanceof HTMLElement && tree.current?.contains(focused) ? focused.dataset.path : undefined
      setChildren(next)
      setLoading(false)
      if (absent.length) setExpanded(current => current.filter(path => !absent.includes(path)))
      if (focusAfterLoad.current || focusedPath) {
        setFocusRequest(focusAfterLoad.current ?? { path: focusedPath ?? null })
        focusAfterLoad.current = null
      }
    })
    return () => { disposed = true }
  }, [visible, root, hidden, expanded, diskVersion, reloadCount])

  useEffect(() => {
    if (!visible) return
    onWatch(expanded)
    return () => onWatch([])
  }, [expanded, onWatch, visible])

  useEffect(() => {
    if (root && activePath && isDescendant(root, activePath)) {
      setExpanded(current => expandParents(current, root, activePath))
      setSelected(activePath)
    }
  }, [root, activePath])

  useLayoutEffect(() => {
    if (!focusRequest) return
    const item = focusRequest.path ? byPath.current.get(focusRequest.path) : undefined
    const current = document.activeElement
    if (current === document.body || current?.closest('.explorer')) {
      const target = item ?? (root ? byPath.current.get(root) : undefined) ?? tree.current ?? start.current
      target?.focus({ preventScroll: true })
      item?.scrollIntoView({ block: 'nearest' })
    }
    setFocusRequest(null)
  }, [focusRequest, root])

  useEffect(() => {
    if (!visible) {
      setMenu(null)
      return
    }
    if (!menu) return
    contextMenu.current?.querySelector('button')?.focus()
    function dismiss(event: PointerEvent) {
      if (!(event.target instanceof Element) || !event.target.closest('.tree-menu')) setMenu(null)
    }
    window.addEventListener('pointerdown', dismiss)
    return () => window.removeEventListener('pointerdown', dismiss)
  }, [menu, visible])

  const rows: Row[] = []
  function visit(parent: string, depth: number) {
    for (const item of children[parent] ?? []) {
      rows.push({ ...item, depth, parent })
      if (item.directory && expanded.includes(item.path)) visit(item.path, depth + 1)
    }
  }
  if (root) {
    rows.push({ path: root, name: fileName(root), directory: true, hidden: false, parent: root, depth: -1 })
    visit(root, 0)
  }
  const current = rows.find(row => row.path === selected) ?? rows[0]

  function select(path: string) {
    setSelected(path)
    const item = byPath.current.get(path)
    item?.focus({ preventScroll: true })
    item?.scrollIntoView({ block: 'nearest' })
  }

  function enter(row: Row, split?: Split) {
    if (!row.directory) { onOpenFile(row.path, split); return }
    if (row.path !== root && !expanded.includes(row.path)) setExpanded(current => [...current, row.path])
    else {
      const first = children[row.path]?.[0]
      if (first) select(first.path)
    }
  }

  function collapse(row: Row) {
    if (row.path === root) { setExpanded([]); return }
    if (row.directory && expanded.includes(row.path)) {
      setExpanded(current => current.filter(path => !isDescendant(row.path, path)))
      select(row.path)
    } else select(row.parent)
  }

  function context(x: number, y: number, row?: Row) {
    if (row) setSelected(row.path)
    setMenu({ x: Math.max(4, Math.min(x, window.innerWidth - 215)), y: Math.max(4, Math.min(y, window.innerHeight - 300)), row })
  }

  function moved(source: string, target: string) {
    if (source === target) return
    const relocate = (path: string) => isDescendant(source, path) ? target + path.slice(source.length) : path
    onMove(source, target)
    setExpanded(current => current.map(relocate))
    setClip(current => {
      if (!current || !isDescendant(source, current.row.path)) return current
      const path = relocate(current.row.path)
      const parent = root ? parentPaths(root, path).at(-1) ?? root : current.row.parent
      return { ...current, row: { ...current.row, path, parent, name: fileName(path) } }
    })
  }

  async function change(action: FileAction, row?: Row, initial?: string) {
    if (!root || busy.current) return
    busy.current = true
    let restore = row?.path ?? null
    let changed = false
    let draft = initial
    const directory = row ? (row.directory ? row.path : row.parent) : root
    try {
      let target: string | null = null
      switch (action) {
        case 'create':
        case 'directory': {
          const folder = action === 'directory'
          const response = await ask({
            title: folder ? t('新規フォルダ') : t('新規ファイル'),
            message: folder ? directory : `${directory} ${t('に作成します。名前の末尾に / を付けるとフォルダを作成します。')}`,
            input: { label: t('名前'), required: true, placeholder: folder ? t('資料') : t('メモ.md'),
              initial: draft, selectTo: draft?.length },
            choices: [cancel, { value: 'apply', label: t('作成'), primary: true }],
          })
          if (response.choice !== 'apply' || !response.input) return
          draft = response.input
          const folderPath = folder || /[/\\\\]$/.test(response.input)
          target = await editEntry(folderPath ? 'folder' : 'file', { directory, name: response.input.replace(/[/\\\\]+$/, '') })
          break
        }
        case 'rename':
        case 'basename': {
          if (!row) return
          const response = await ask({
            title: t('名前を変更'),
            input: { label: t('新しい名前'), required: true, initial: row.name,
              selectTo: action === 'basename' ? stemLength(row) : row.name.length },
            choices: [cancel, { value: 'apply', label: t('変更'), primary: true }],
          })
          if (response.choice !== 'apply' || !response.input) return
          target = await editEntry('rename', { source: row.path, name: response.input })
          if (target) moved(row.path, target)
          break
        }
        case 'trash': {
          if (!row) return
          const response = await ask({
            title: t('ごみ箱へ移動しますか？'), message: row.path,
            choices: [cancel, { value: 'trash', label: t('移動'), danger: true }],
          })
          if (response.choice !== 'trash') return
          await editEntry('trash', { source: row.path })
          const neighbor = rows.slice(rows.indexOf(row) + 1).find(item => item.parent === row.parent)
            ?? rows.slice(0, rows.indexOf(row)).findLast(item => item.parent === row.parent)
          restore = neighbor?.path ?? (row.parent !== root ? row.parent : null)
          setSelected(restore)
          setExpanded(paths => paths.filter(path => !isDescendant(row.path, path)))
          setClip(current => current && isDescendant(row.path, current.row.path) ? null : current)
          changed = true
          break
        }
        case 'copy':
        case 'move': {
          if (!row) return
          const copy = action === 'copy'
          const relative = relativePath(root, row.path)
          const initial = copy ? relative.slice(0, -row.name.length) + copyName(row) : relative
          const response = await ask({
            title: copy ? t('項目をコピー') : t('項目を移動'),
            input: { label: t('開いているフォルダからの相対パス'), initial, selectTo: initial.length, required: true },
            choices: [cancel, { value: 'apply', label: copy ? t('コピー') : t('移動'), primary: true }],
          })
          if (response.choice !== 'apply' || !response.input) return
          target = await editEntry(action, { source: row.path, directory: root, name: response.input })
          if (target && !copy) moved(row.path, target)
          break
        }
        case 'paste': {
          if (!clip) { onError(new Error(t('y または x で貼り付け元を選んでください'))); return }
          const sameDirectory = clip.row.parent === directory
          const name = sameDirectory && !clip.cut ? copyName(clip.row) : clip.row.name
          target = await editEntry(clip.cut ? 'move' : 'copy', { source: clip.row.path, directory, name })
          if (target && clip.cut) { moved(clip.row.path, target); setClip(null) }
          break
        }
      }
      if (target) {
        restore = target
        setSelected(target)
        setExpanded(current => expandParents(current, root, target))
        changed = true
      }
    } catch (error) {
      onError(error)
      if (nativeError(error).kind === 'directory-unavailable') {
        if (directory === root) onRootUnavailable(root)
        else reload()
        if (action === 'create' || action === 'directory') onOpenFolder({ action, initial: draft })
      }
    } finally {
      busy.current = false
      if (changed) {
        focusAfterLoad.current = { path: restore }
        reload()
      } else setFocusRequest({ path: restore })
    }
  }

  const beginCreation = useEffectEvent((request: CreationRequest) => {
    onCreationStarted()
    void change(request.action, undefined, request.initial)
  })
  useEffect(() => {
    if (root && pendingCreation) beginCreation(pendingCreation)
  }, [root, pendingCreation])

  async function showHelp() {
    await ask({
      title: t('エクスプローラーのキー操作'),
      details: <dl className="tree-key-help">
        {treeBindings.map(({ action, keys, label }) => <div key={action}>
          <dt>{keys.map(key => <kbd key={key}>{keyLabels[key] ?? key}</kbd>)}</dt><dd>{label}</dd>
        </div>)}
      </dl>,
      choices: [{ value: 'cancel', label: t('閉じる') }],
    })
    setFocusRequest({ path: current?.path ?? null })
  }

  function keydown(event: KeyboardEvent<HTMLElement>) {
    if (menu || composing(event.nativeEvent) || event.ctrlKey || event.metaKey || event.altKey) return
    const action = treeActionByKey.get(event.key)
    if (!action) return
    const inTree = tree.current?.contains(event.target as Node)
    if (!inTree && !['close', 'help', 'create', 'directory', 'search'].includes(action)) return
    const row = current
    const entry = row?.path === root ? undefined : row
    const index = row ? rows.indexOf(row) : -1
    switch (action) {
      case 'down':
      case 'up': {
        const offset = action === 'down' ? 1 : -1
        const next = rows[Math.max(0, Math.min(rows.length - 1, index + offset))]
        if (next) select(next.path)
        break
      }
      case 'collapse': if (row) collapse(row); break
      case 'enter': if (row) enter(row); break
      case 'create':
      case 'directory':
        if (root) void change(action, entry)
        else onOpenFolder({ action })
        break
      case 'rename':
      case 'basename':
      case 'trash':
      case 'copy':
      case 'move':
      case 'paste': void change(action, entry); break
      case 'yank':
      case 'cut': if (entry) setClip({ row: entry, cut: action === 'cut' }); break
      case 'path': if (row) void writeClipboard(row.path).catch(onError); break
      case 'search': onFind(); break
      case 'horizontal':
      case 'vertical': if (row) enter(row, action); break
      case 'collapseAll':
        setExpanded([])
        if (root) select(root)
        break
      case 'refresh': reload(); break
      case 'hidden': onToggleHidden(); break
      case 'menu':
        if (row) {
          const rect = byPath.current.get(row.path)?.getBoundingClientRect()
          context(rect?.right ?? width, rect?.top ?? 90, entry)
        }
        break
      case 'close': onClose(); break
      case 'help': void showHelp(); break
    }
    event.preventDefault()
    event.stopPropagation()
  }

  const items = menu ? [
    ...(menu.row ? [
      { label: t('開く・展開'), hint: 'Enter', run: () => menu.row && enter(menu.row) },
      { label: t('名前を変更'), hint: 'r', run: () => void change('rename', menu.row) },
      { label: t('コピー'), hint: 'y', run: () => menu.row && setClip({ row: menu.row, cut: false }) },
      { label: t('切り取り'), hint: 'x', run: () => menu.row && setClip({ row: menu.row, cut: true }) },
      { label: t('パスをコピー'), hint: 'Y', run: () => menu.row && void writeClipboard(menu.row.path).catch(onError) },
    ] : []),
    { label: t('新規ファイル'), hint: 'a', run: () => void change('create', menu.row) },
    { label: t('新規フォルダ'), hint: 'A', run: () => void change('directory', menu.row) },
    ...(clip ? [{ label: t('貼り付け'), hint: 'p', run: () => void change('paste', menu.row) }] : []),
    ...(menu.row ? [{ label: t('ごみ箱へ移動'), hint: 'd', run: () => void change('trash', menu.row) }] : []),
    { label: hidden ? t('隠しファイルを非表示') : t('隠しファイルを表示'), hint: 'H', run: onToggleHidden },
  ] : []
  return <aside className="explorer select-none" style={{ width }} hidden={!visible} onKeyDown={keydown} aria-label={t('エクスプローラー')}>
    <div className="explorer-head">
      <span>{t('エクスプローラー')}</span>
      <button type="button" className="icon-button" title={t('フォルダを開く')} aria-label={t('フォルダを開く')} onClick={() => onOpenFolder()}><FolderSearch size={15} /></button>
      {root && <button type="button" className="icon-button" title={t('新規ファイル (a)')} aria-label={t('新規ファイル')} onClick={() => void change('create', current?.path === root ? undefined : current)}><Plus size={15} /></button>}
      {root && <button type="button" className="icon-button" title={t('再読み込み (R)')} aria-label={t('再読み込み')} onClick={reload}><RefreshCw size={14} /></button>}
      <button type="button" className="icon-button" title={t('キー操作一覧 (?)')} aria-label={t('キー操作一覧')} onClick={() => void showHelp()}><CircleHelp size={14} /></button>
      <button type="button" className="icon-button" title={t('エクスプローラーを閉じる (q)')} aria-label={t('エクスプローラーを閉じる')} onClick={onClose}><X size={15} /></button>
    </div>
    {root ? <>
      <div className="explorer-tree" role="tree" aria-label={t('フォルダ内の項目')} aria-busy={loading} tabIndex={0}
        ref={tree} onContextMenu={event => {
          if (event.target === event.currentTarget) { event.preventDefault(); context(event.clientX, event.clientY) }
        }}>
        {rows.map(item => {
          const isRoot = item.path === root
          const expandedItem = isRoot || expanded.includes(item.path)
          return <button type="button" key={item.path} role="treeitem" aria-level={item.depth + 2}
            className={isRoot ? 'explorer-root' : undefined}
            aria-expanded={item.directory ? expandedItem : undefined} aria-selected={item.path === current?.path}
            data-path={item.path} data-active-file={item.path === activePath} data-cut={clip?.cut && clip.row.path === item.path}
            title={item.path} tabIndex={item.path === current?.path ? 0 : -1}
            style={{ paddingInlineStart: isRoot ? 7 : 7 + item.depth * 15 }}
            ref={element => { if (element) byPath.current.set(item.path, element); else byPath.current.delete(item.path) }}
            onFocus={() => setSelected(item.path)}
            onClick={() => {
              setSelected(item.path)
              if (isRoot) select(item.path)
              else if (item.directory && expandedItem) collapse(item)
              else enter(item)
            }}
            onContextMenu={event => {
              event.preventDefault()
              if (isRoot) select(item.path)
              context(event.clientX, event.clientY, isRoot ? undefined : item)
            }}>
            {item.directory ? (expandedItem ? <ChevronDown size={13} /> : <ChevronRight size={13} />) : <span className="tree-chevron" />}
            {icon(item, expandedItem)}<span className="entry-name">{item.name}</span>
          </button>
        })}
        {rows.length === 1 && !loading && <p className="tree-empty">{t('項目がありません。')}<kbd>a</kbd> {t('で作成できます。')}</p>}
      </div>
      {clip && <p className="tree-clipboard" role="status" title={clip.row.path}>
        {clip.cut ? t('切り取り済み') : t('コピー済み')} <span>{clip.row.name}</span> <kbd>p</kbd>
      </p>}
    </> : <div className="tree-start"><button type="button" ref={start} onClick={() => onOpenFolder()}><FolderOpen size={16} /> {t('フォルダを開く…')}</button></div>}
    {menu && <div className="menu-list tree-menu" role="menu" aria-label={t('項目操作')} ref={contextMenu}
      style={{ left: menu.x, top: menu.y }} onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault()
          setMenu(null)
          setFocusRequest({ path: menu.row?.path ?? null })
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          const buttons = Array.from(event.currentTarget.querySelectorAll('button'))
          const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
          buttons[(index + buttons.length + (event.key === 'ArrowDown' ? 1 : -1)) % buttons.length]?.focus()
        }
      }}>
      {items.map(item => <button type="button" role="menuitem" key={item.label} onClick={() => {
        setMenu(null)
        setFocusRequest({ path: menu.row?.path ?? null })
        item.run()
      }}>
        {item.label}<kbd>{item.hint}</kbd>
      </button>)}
    </div>}
    <div className="explorer-resize" role="separator" aria-label={t('エクスプローラーの幅')} aria-orientation="vertical"
      aria-valuenow={width} aria-valuemin={175} aria-valuemax={460} tabIndex={0}
      onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
      onPointerMove={event => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) onWidth(event.clientX)
      }}
      onKeyDown={event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          onWidth(width + (event.key === 'ArrowRight' ? 12 : -12))
        }
      }} />
  </aside>
}
