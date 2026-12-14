import { locale, t } from './i18n'
import { CornerDownLeft, FileSearch, Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { fileName, native, nativeError } from './native'
import type { SearchHit, SearchResult } from './native'
import { Modal } from './ui'
import type { MenuItem } from './ui'

export type PickerKind = 'files' | 'grep' | 'recent' | 'commands'
type Item = { id: string; title: string; detail?: string; shortcut?: string; run: () => void }
const titles = (): Record<PickerKind, string> => ({
  files: t('ファイル検索'), grep: t('フォルダ内の文字列検索'), recent: t('最近開いたファイル'), commands: t('コマンドパレット'),
})

function fuzzy(text: string, query: string) {
  let start = 0
  let score = 0
  for (const char of query.toLowerCase()) {
    const i = text.toLowerCase().indexOf(char, start)
    if (i < 0) return Number.POSITIVE_INFINITY
    score += i - start
    start = i + char.length
  }
  return score + text.length / 1000
}

export default function Picker({ kind, root, recent, commands, hidden, onOpen, onClose }: {
  kind: PickerKind; root: string | null; recent: string[]; commands: MenuItem[];
  hidden: boolean; onOpen: (hit: SearchHit) => void; onClose: (accepted?: boolean) => void
}) {
  const [query, setQuery] = useState('')
  const [request, setRequest] = useState<{ query: string; result?: SearchResult; error?: string }>({ query: '' })
  const [selected, setSelected] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const remote = kind === 'files' || kind === 'grep'
  const canSearch = remote && root !== null && (kind !== 'grep' || query.trim() !== '')

  useEffect(() => {
    if (!canSearch || !root) return
    const id = crypto.randomUUID()
    let discarded = false
    let started = false
    const timer = setTimeout(() => {
      started = true
      void native<SearchResult>('search_folder', { root, kind, query, showHidden: hidden, requestId: id })
        .then(result => { if (!discarded) setRequest({ query, result }) })
        .catch(error => { if (!discarded) setRequest({ query, error: nativeError(error).message }) })
    }, 120)
    return () => {
      discarded = true
      clearTimeout(timer)
      if (started) void native('cancel_search', { requestId: id }).catch(() => {})
    }
  }, [canSearch, root, kind, query, hidden])

  const local = useMemo<Item[]>(() => {
    if (kind === 'recent') return recent.map(path => ({
      id: path, title: fileName(path), detail: path,
      run: () => onOpen({ path, relative: path, line: null, preview: null }),
    }))
    if (kind === 'commands') return commands.map((command, index) => ({
      id: String(index), title: command.label, shortcut: command.shortcut, run: command.run,
    }))
    return []
  }, [kind, recent, commands, onOpen])

  const current = request.query === query ? request : undefined
  const items: Item[] = remote ? (current?.result?.hits ?? []).map(hit => ({
    id: `${hit.path}:${hit.line ?? 0}`,
    title: hit.line ? `${hit.relative}:${hit.line}` : fileName(hit.relative),
    detail: hit.preview ?? (fileName(hit.relative) !== hit.relative ? hit.relative : undefined),
    run: () => onOpen(hit),
  })) : local.map(item => ({ item, score: fuzzy(item.detail ?? item.title, query.trim()) }))
    .filter(item => Number.isFinite(item.score)).sort((a, b) => query ? a.score - b.score : 0).map(item => item.item)
  const index = Math.max(0, Math.min(items.length - 1, selected))
  const loading = canSearch && !current?.result && !current?.error

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [index, items.length])

  function run(item: Item) { onClose(true); item.run() }

  const title = titles()[kind]
  return <Modal title={title} className="picker" cancel={() => onClose()}>
    <div className="picker-body">
      <div className="picker-title"><h2>{title}</h2>
        <button type="button" className="icon-button" aria-label={t('検索を閉じる')} onClick={() => onClose()}><X size={15} /></button>
      </div>
      <div className="picker-input"><Search size={16} />
        <input data-autofocus role="combobox" aria-label={title} aria-controls="picker-results"
          aria-expanded={true} aria-autocomplete="list" aria-activedescendant={items[index] ? `hit-${index}` : undefined}
          value={query} placeholder={kind === 'grep' ? t('検索する文字列…') : t('入力して絞り込み…')}
          onChange={event => { setQuery(event.target.value); setSelected(0); setRequest({ query: event.target.value }) }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              setSelected(Math.min(items.length - 1, Math.max(0, index + (event.key === 'ArrowUp' ? -1 : 1))))
            }
            if (event.key === 'Enter' && items[index]) { event.preventDefault(); run(items[index]) }
          }} />
      </div>
      <div className="picker-results" role="listbox" id="picker-results" ref={list} aria-busy={loading}>
        {items.map((item, i) => <button type="button" key={item.id} id={`hit-${i}`} role="option"
          aria-selected={index === i} tabIndex={-1} onMouseEnter={() => setSelected(i)} onClick={() => run(item)}>
          <FileSearch size={15} />
          <span><strong>{item.title}</strong>{item.detail && <small>{item.detail}</small>}</span>
          {item.shortcut && <kbd>{item.shortcut}</kbd>}
        </button>)}
        {items.length === 0 && <p className="picker-empty">{current?.error ?? (loading ? t('検索中…')
          : remote && !root ? t('検索するフォルダを開いてください')
          : kind === 'grep' && !query.trim() ? t('検索する文字列を入力してください')
          : t('候補がありません'))}</p>}
      </div>
      <div className="picker-footer">
        <span>{locale === 'en' ? `${current?.result?.limited ? 'Limit reached · ' : ''}Results: ${items.length}`
          : current?.result?.limited ? `上限に達しました（${items.length} 件表示）` : `${items.length} 件`}</span>
        <kbd>{t('↑ ↓ 選択')}</kbd><kbd><CornerDownLeft size={12} /> {t('開く')}</kbd><kbd>{t('Esc キャンセル')}</kbd>
      </div>
    </div>
  </Modal>
}
