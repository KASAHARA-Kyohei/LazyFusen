import { ChevronDown, ChevronRight, FileCode2, FileJson2, FileText, Folder, FolderOpen, FolderSearch, Plus, RefreshCw, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { detectLanguage } from './languages'
import { editEntry, fileName, isDescendant, listDirectory } from './native'
import type { Entry } from './native'
import type { DialogSpec } from './ui'

type Row = Entry & { depth: number; parent: string }
type ExplorerProps = {
  root: string | null; activePath?: string | null; hidden: boolean; diskVersion: number; width: number
  onOpenFolder: () => void; onOpenFile: (path: string) => void; onClose: () => void; onToggleHidden: () => void
  onFocusTarget: (target: HTMLElement | null) => void
  onWatch: (paths: string[]) => void; onMove: (source: string, target: string) => void
  onWidth: (width: number) => void; onError: (error: unknown) => void
  ask: (spec: DialogSpec) => Promise<{ choice: string; input?: string }>
}

const cancel = { value: 'cancel', label: 'キャンセル' }

function icon(entry: Entry, expanded: boolean) {
  if (entry.directory) return expanded ? <FolderOpen size={15} className="folder-icon" /> : <Folder size={15} className="folder-icon" />
  if (detectLanguage(entry.name) === 'JSON') return <FileJson2 size={14} className="code-icon" />
  if (detectLanguage(entry.name) !== 'Plain Text') return <FileCode2 size={14} className="code-icon" />
  return <FileText size={14} />
}

export default function Explorer({ root, activePath, hidden, diskVersion, width, onOpenFolder, onOpenFile, onClose,
  onToggleHidden, onFocusTarget, onWatch, onMove, onWidth, onError, ask }: ExplorerProps) {
  const [children, setChildren] = useState<Record<string, Entry[]>>({})
  const [expanded, setExpanded] = useState<string[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; row?: Row } | null>(null)
  const [clip, setClip] = useState<{ row: Row; cut: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const tree = useRef<HTMLDivElement>(null)
  const start = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    onFocusTarget(tree.current ?? start.current)
    return () => onFocusTarget(null)
  }, [onFocusTarget])
  const byPath = useRef(new Map<string, HTMLButtonElement>())
  const generation = useRef(0)
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError

  const reload = useCallback(async () => {
    if (!root) return
    const version = ++generation.current
    setLoading(true)
    const listed = await Promise.allSettled([root, ...expanded].map(async path => [path, await listDirectory(path, hidden)] as const))
    if (generation.current !== version) return
    const next: Record<string, Entry[]> = {}
    const absent: string[] = []
    for (const [index, result] of listed.entries()) {
      if (result.status === 'fulfilled') next[result.value[0]] = result.value[1]
      else if (index === 0) onErrorRef.current(result.reason)
      else absent.push(expanded[index - 1])
    }
    setChildren(next)
    setLoading(false)
    if (absent.length) setExpanded(current => current.filter(path => !absent.includes(path)))
  }, [root, hidden, expanded])

  useEffect(() => {
    void reload()
    return () => { generation.current += 1 }
  }, [reload, diskVersion])

  useEffect(() => {
    onWatch(expanded)
    return () => onWatch([])
  }, [expanded, onWatch])

  useEffect(() => {
    if (!menu) return
    function dismiss(event: PointerEvent) {
      if (!(event.target instanceof Element) || !event.target.closest('.tree-menu')) setMenu(null)
    }
    function escape(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') { setMenu(null); tree.current?.focus() }
    }
    window.addEventListener('pointerdown', dismiss)
    window.addEventListener('keydown', escape, true)
    return () => {
      window.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('keydown', escape, true)
    }
  }, [menu])

  const rows: Row[] = []
  function visit(parent: string, depth: number) {
    for (const item of children[parent] ?? []) {
      rows.push({ ...item, depth, parent })
      if (item.directory && expanded.includes(item.path)) visit(item.path, depth + 1)
    }
  }
  if (root) visit(root, 0)
  const current = rows.find(row => row.path === selected)

  function select(path: string) {
    setSelected(path)
    byPath.current.get(path)?.focus({ preventScroll: true })
    byPath.current.get(path)?.scrollIntoView({ block: 'nearest' })
  }

  function open(row: Row) {
    if (row.directory) setExpanded(current => current.includes(row.path)
      ? current.filter(path => !isDescendant(row.path, path)) : [...current, row.path])
    else onOpenFile(row.path)
  }

  function context(x: number, y: number, row?: Row) {
    if (row) setSelected(row.path)
    setMenu({ x: Math.max(4, Math.min(x, window.innerWidth - 215)), y: Math.max(4, Math.min(y, window.innerHeight - 260)), row })
  }

  async function change(action: 'create' | 'rename' | 'trash' | 'paste', row = current) {
    if (!root || busy) return
    const directory = row ? (row.directory ? row.path : row.parent) : root
    setBusy(true)
    try {
      if (action === 'create') {
        const response = await ask({
          title: '新しい項目', message: directory, input: { label: '名前', required: true },
          choices: [cancel, { value: 'file', label: 'ファイル', primary: true }, { value: 'folder', label: 'フォルダ' }],
        })
        if (!response.input || (response.choice !== 'file' && response.choice !== 'folder')) return
        const created = await editEntry(response.choice, { directory, name: response.input })
        if (created) setSelected(created)
        if (directory !== root && !expanded.includes(directory)) setExpanded(current => [...current, directory])
      }
      if (action === 'rename' && row) {
        const response = await ask({
          title: '名前を変更', input: { label: '新しい名前', initial: row.name, required: true },
          choices: [cancel, { value: 'rename', label: '変更', primary: true }],
        })
        if (response.choice !== 'rename' || !response.input) return
        const renamed = await editEntry('rename', { source: row.path, name: response.input })
        if (renamed) { onMove(row.path, renamed); setSelected(renamed) }
      }
      if (action === 'trash' && row) {
        const response = await ask({
          title: 'ごみ箱へ移動しますか？', message: row.path,
          choices: [cancel, { value: 'trash', label: '移動', danger: true }],
        })
        if (response.choice !== 'trash') return
        await editEntry('trash', { source: row.path })
        setSelected(row.parent)
      }
      if (action === 'paste' && clip) {
        let name = clip.row.name
        if (directory === clip.row.parent && !clip.cut) {
          const dot = !clip.row.directory ? name.lastIndexOf('.') : -1
          name = dot > 0 ? `${name.slice(0, dot)} のコピー${name.slice(dot)}` : `${name} のコピー`
        }
        const target = await editEntry(clip.cut ? 'move' : 'copy', { source: clip.row.path, directory, name })
        if (target) {
          if (clip.cut) { onMove(clip.row.path, target); setClip(null) }
          setSelected(target)
        }
      }
      void reload()
    } catch (error) { onError(error) }
    finally {
      setBusy(false)
      tree.current?.focus()
    }
  }

  function keydown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
    const row = current ?? rows[0]
    const index = row ? rows.indexOf(row) : -1
    switch (event.key) {
      case 'j':
      case 'ArrowDown': if (rows[Math.min(rows.length - 1, selected ? index + 1 : index)]) select(rows[Math.min(rows.length - 1, selected ? index + 1 : index)].path); break
      case 'k':
      case 'ArrowUp': if (rows[Math.max(0, index - 1)]) select(rows[Math.max(0, index - 1)].path); break
      case 'h':
      case 'ArrowLeft':
        if (row?.directory && expanded.includes(row.path)) open(row)
        else if (row?.parent && row.parent !== root) select(row.parent)
        break
      case 'l':
      case 'ArrowRight': if (row?.directory && !expanded.includes(row.path)) open(row); break
      case 'Enter': if (row) open(row); break
      case 'a': void change('create'); break
      case 'd': void change('trash'); break
      case 'r': void change('rename'); break
      case 'y': if (row) setClip({ row, cut: false }); break
      case 'x': if (row) setClip({ row, cut: true }); break
      case 'p': void change('paste'); break
      case 'R': void reload(); break
      case 'H': onToggleHidden(); break
      case 'ContextMenu':
        if (row) { const rect = byPath.current.get(row.path)?.getBoundingClientRect(); context(rect?.right ?? width, rect?.top ?? 90, row) }
        break
      default: return
    }
    event.preventDefault()
    event.stopPropagation()
  }

  const items = menu ? [
    ...(menu.row ? [
      { label: menu.row.directory ? '展開・折りたたみ' : '開く', run: () => menu.row && open(menu.row) },
      { label: '名前を変更', hint: 'r', run: () => void change('rename', menu.row) },
      { label: 'コピー', hint: 'y', run: () => menu.row && setClip({ row: menu.row, cut: false }) },
      { label: '切り取り', hint: 'x', run: () => menu.row && setClip({ row: menu.row, cut: true }) },
    ] : []),
    { label: '新規ファイル・フォルダ', hint: 'a', run: () => void change('create', menu.row) },
    ...(clip ? [{ label: '貼り付け', hint: 'p', run: () => void change('paste', menu.row) }] : []),
    ...(menu.row ? [{ label: 'ごみ箱へ移動', hint: 'd', run: () => void change('trash', menu.row) }] : []),
    { label: hidden ? '隠しファイルを非表示' : '隠しファイルを表示', hint: 'H', run: onToggleHidden },
  ] : []
  return <aside className="explorer select-none" style={{ width }} onKeyDown={event => {
    if (menu || event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.key !== 'q') return
    event.preventDefault()
    event.stopPropagation()
    onClose()
  }}>
    <div className="explorer-head">
      <span>エクスプローラー</span>
      <button type="button" className="icon-button" title="フォルダを開く" aria-label="フォルダを開く" onClick={onOpenFolder}><FolderSearch size={15} /></button>
      {root && <>
        <button type="button" className="icon-button" title="新規ファイル・フォルダ" aria-label="新規ファイル・フォルダ" onClick={() => void change('create')}><Plus size={15} /></button>
        <button type="button" className="icon-button" title="再読み込み" aria-label="再読み込み" onClick={() => void reload()}><RefreshCw size={14} /></button>
      </>}
      <button type="button" className="icon-button" title="エクスプローラーを閉じる" aria-label="エクスプローラーを閉じる" onClick={onClose}><X size={15} /></button>
    </div>
    {root ? <>
      <div className="explorer-root" title={root}><FolderOpen size={14} /><span>{fileName(root)}</span></div>
      <div className="explorer-tree" role="tree" aria-label="フォルダ内の項目" aria-busy={loading} tabIndex={0}
        ref={tree} onKeyDown={keydown} onContextMenu={event => {
          if (event.target === event.currentTarget) { event.preventDefault(); context(event.clientX, event.clientY) }
        }}>
        {rows.map(item => {
          const expandedItem = expanded.includes(item.path)
          return <button type="button" key={item.path} role="treeitem" aria-level={item.depth + 1}
            aria-expanded={item.directory ? expandedItem : undefined} aria-selected={item.path === selected}
            data-active-file={item.path === activePath} data-cut={clip?.cut && clip.row.path === item.path}
            title={item.path} tabIndex={item.path === selected ? 0 : -1}
            style={{ paddingInlineStart: 7 + item.depth * 15 }}
            ref={element => { if (element) byPath.current.set(item.path, element); else byPath.current.delete(item.path) }}
            onFocus={() => setSelected(item.path)}
            onClick={() => { setSelected(item.path); open(item) }}
            onContextMenu={event => { event.preventDefault(); context(event.clientX, event.clientY, item) }}>
            {item.directory ? (expandedItem ? <ChevronDown size={13} /> : <ChevronRight size={13} />) : <span className="tree-chevron" />}
            {icon(item, expandedItem)}<span className="entry-name">{item.name}</span>
          </button>
        })}
        {!rows.length && !loading && <p className="tree-empty">項目がありません</p>}
      </div>
    </> : <div className="tree-start"><button type="button" ref={start} onClick={onOpenFolder}><FolderOpen size={16} /> フォルダを開く…</button></div>}
    {menu && <div className="menu-list tree-menu" role="menu" aria-label="項目操作" style={{ left: menu.x, top: menu.y }}>
      {items.map(item => <button type="button" role="menuitem" key={item.label} onClick={() => { setMenu(null); item.run() }}>
        {item.label}{'hint' in item && <kbd>{item.hint}</kbd>}
      </button>)}
    </div>}
    <div className="explorer-resize" role="separator" aria-label="エクスプローラーの幅" aria-orientation="vertical"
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
