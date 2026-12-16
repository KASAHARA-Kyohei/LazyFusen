import { t } from './i18n'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language'
import { search, searchKeymap } from '@codemirror/search'
import { Compartment, EditorState, Prec, Text, Transaction } from '@codemirror/state'
import type { Extension, TransactionSpec } from '@codemirror/state'
import { drawSelection, EditorView, gutter, GutterMarker, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, placeholder } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { getCM, Vim, vim } from '@replit/codemirror-vim'
import { exEntries } from './bindings'
import { VimClipboard } from './vimClipboard'
import { cursorMotion } from './cursorMotion'
import { detectLanguage, loadLanguage, plainText } from './languages'
import { defaultFormat, fileName, isDescendant } from './native'
import type { Format, Opened } from './native'
import { backupText, restoreText, type SavedTab } from './session'
import type { Settings } from './settings'
import { scrollAnimationDuration, smoothScroll } from './smoothScroll'

export type ExAction = 'save' | 'close' | 'saveClose' | 'discard'
export type Mode = 'NORMAL' | 'INSERT' | 'VISUAL' | 'VISUAL LINE' | 'VISUAL BLOCK' | 'COMMAND' | 'REPLACE' | 'EDIT'
export type Tab = { id: string; name: string; path: string | null; dirty: boolean; external?: boolean; format: Format; language: string }
type Buffer = { tab: Tab; state: EditorState; saved: Text; savedFormat: Format; revision: string | null; large: boolean; unknownBase: boolean; autoLanguage: boolean }
type Status = { mode: Mode; line: number; column: number; percent: number }

const translation = new Compartment()

function editorLabels(settings: Settings) {
  return [
    placeholder(t('メモを入力…')),
    EditorView.contentAttributes.of({ 'aria-label': t('テキストエディタ'), spellcheck: 'false' }),
    EditorState.phrases.of(settings.locale === 'ja' ? {
      Find: '検索', Replace: '置換', next: '次へ', previous: '前へ', all: 'すべて',
      'match case': '大文字と小文字を区別', regexp: '正規表現', 'by word': '単語単位',
      replace: '置換', 'replace all': 'すべて置換', close: '閉じる',
    } : {}),
  ]
}

function untitledName(name: string) {
  return name.replace(/^(無題|Untitled)(?= [0-9]+$|$)/, t('無題'))
}

const options = new Compartment()
const vimMode = new Compartment()
const syntax = new Compartment()
const theme = new Compartment()
const scrollMotion = new Compartment()
const exHandlers = new WeakMap<EditorView, (action: ExAction) => void>()
const statusByView = new WeakMap<EditorView, () => void>()
const largeText = 2 * 1024 * 1024

Vim.defineEx('write', 'w', cm => exHandlers.get(cm.cm6)?.('save'))
Vim.defineEx('quit', 'q', (cm, params) =>
  exHandlers.get(cm.cm6)?.(params.commandName.endsWith('!') || /^\s*q(?:uit)?!/.test(params.input) || params.argString?.trim() === '!' ? 'discard' : 'close'))
Vim.defineEx('wq', 'wq', cm => exHandlers.get(cm.cm6)?.('saveClose'))

const highlighting = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.modifier], color: 'var(--syntax-mauve)' },
  { tag: [tags.string, tags.regexp, tags.special(tags.string)], color: 'var(--syntax-green)' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: 'var(--syntax-peach)' },
  { tag: [tags.comment, tags.meta], color: 'var(--muted)', fontStyle: 'italic' },
  { tag: [tags.function(tags.variableName), tags.definition(tags.variableName), tags.link], color: 'var(--syntax-blue)' },
  { tag: [tags.className, tags.typeName, tags.tagName, tags.heading], color: 'var(--syntax-mauve)', fontWeight: '600' },
  { tag: [tags.propertyName, tags.attributeName], color: 'var(--syntax-blue)' },
  { tag: tags.processingInstruction, color: 'var(--syntax-peach)', fontWeight: '600' },
  { tag: tags.contentSeparator, color: 'var(--syntax-blue)' },
  { tag: tags.url, color: 'var(--syntax-blue)', textDecoration: 'underline' },
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: tags.monospace, color: 'var(--syntax-green)' },
])

class RelativeNumber extends GutterMarker {
  constructor(private number: number) { super() }
  eq(other: RelativeNumber) { return this.number === other.number }
  toDOM() { return document.createTextNode(String(this.number)) }
}

const relativeNumbers = gutter({
  class: 'cm-lineNumbers',
  lineMarker(view, line) {
    const doc = view.state.doc
    return new RelativeNumber(Math.abs(doc.lineAt(line.from).number - doc.lineAt(view.state.selection.main.head).number))
  },
  initialSpacer: view => new RelativeNumber(view.state.doc.lines),
  updateSpacer: (_spacer, update) => new RelativeNumber(update.state.doc.lines),
  lineMarkerChange: update => update.selectionSet || update.docChanged,
})
const softTheme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'var(--editor)', color: 'var(--text)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--editor-font)', lineHeight: '1.65' },
  '.cm-content': { padding: '16px 0 22px', caretColor: 'var(--accent)' },
  '.cm-line': { padding: '0 16px 0 12px' },
  '.cm-gutters': { backgroundColor: 'var(--editor)', color: 'var(--muted)', border: 0 },
  '.cm-lineNumbers .cm-gutterElement': { minWidth: '40px', padding: '0 9px' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--editor-line)' },
  '.cm-activeLineGutter': { color: 'var(--text)' },
  '.cm-cursor': { borderLeftColor: 'var(--accent)', borderLeftWidth: '2px' },
  '.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { background: 'var(--selection) !important' },
  '.cm-placeholder': { color: 'var(--muted)' },
  '.cm-panels': { backgroundColor: 'var(--surface)', color: 'var(--text)' },
  '.cm-panels.cm-panels-bottom': { borderTop: '1px solid var(--border)' },
  '.cm-textfield, .cm-button': { background: 'var(--editor) !important', color: 'var(--text)', border: '1px solid var(--border)' },
  '.cm-panel.cm-search': { padding: '8px 24px 8px 10px' },
  '.cm-vim-panel': { minHeight: '26px', alignItems: 'center' },
  '.cm-vim-panel input': { color: 'var(--text)' },
})
const darkTheme = EditorView.theme({}, { dark: true })

function optionExtensions(settings: Settings, large: boolean): Extension {
  return [
    settings.numbers === 'off' ? [] : settings.numbers === 'relative' ? relativeNumbers : lineNumbers(),
    settings.wrap && !large ? EditorView.lineWrapping : [],
    !large ? [indentOnInput(), bracketMatching()] : [],
  ]
}

function currentMode(view: EditorView | undefined, settings: Settings): Mode {
  if (!settings.vim) return 'EDIT'
  const cm = view && getCM(view)
  if (cm?.state.dialog) return 'COMMAND'
  const state = cm?.state.vim
  if (state?.insertMode) return cm?.state.overwrite ? 'REPLACE' : 'INSERT'
  if (state?.visualMode) return state.visualLine ? 'VISUAL LINE' : state.visualBlock ? 'VISUAL BLOCK' : 'VISUAL'
  return 'NORMAL'
}

function sameFormat(a: Format, b: Format) { return a.encoding === b.encoding && a.ending === b.ending }

export function composing(event: KeyboardEvent) {
  return event.isComposing || event.keyCode === 229 || event.key === 'Process'
}

export class Workspace {
  private buffers = new Map<string, Buffer>()
  private tabs: Tab[] = []
  private status: Status = { mode: 'NORMAL', line: 1, column: 1, percent: 0 }
  private tabListeners = new Set<() => void>()
  private changeListeners = new Set<() => void>()
  private statusListeners = new Set<() => void>()
  private view: EditorView | undefined
  private mounts = new Map<EditorView, string>()
  private current: string | null = null
  private serial = 0
  private insertEscape = ''
  private exMappings: string[] = []

  readonly clipboard: VimClipboard

  constructor(private settings: Settings, private onError: (error: unknown) => void) {
    this.clipboard = new VimClipboard(onError)
  }

  getTabs = () => this.tabs
  getStatus = () => this.status
  getActive() { return this.current }
  getView() { return this.view }
  getBuffer(id: string) { return this.buffers.get(id) }
  subscribeTabs = (listener: () => void) => {
    this.tabListeners.add(listener)
    return () => { this.tabListeners.delete(listener) }
  }
  subscribeChanges = (listener: () => void) => {
    this.changeListeners.add(listener)
    return () => { this.changeListeners.delete(listener) }
  }
  private publishChanges() {
    for (const listener of this.changeListeners) listener()
  }
  subscribeStatus = (listener: () => void) => {
    this.statusListeners.add(listener)
    return () => { this.statusListeners.delete(listener) }
  }

  private publishTabs() {
    for (const listener of this.tabListeners) listener()
    this.publishChanges()
  }

  private updateTab(buffer: Buffer, update: Partial<Tab>) {
    buffer.tab = { ...buffer.tab, ...update }
    this.tabs = this.tabs.map(tab => tab.id === buffer.tab.id ? buffer.tab : tab)
    this.publishTabs()
  }

  create(opened?: Opened, snapshot?: SavedTab): string {
    const id = crypto.randomUUID()
    const path = snapshot ? snapshot.path : opened?.path ?? null
    const name = path ? fileName(path) : snapshot ? untitledName(snapshot.name) : (++this.serial === 1 ? t('無題') : `${t('無題')} ${this.serial}`)
    const ordinal = /^(?:無題|Untitled)(?: (\d+))?$/.exec(name)
    if (ordinal) this.serial = Math.max(this.serial, Number(ordinal[1] ?? 1))
    const knownLanguage = snapshot && !snapshot.autoLanguage ? snapshot.language : detectLanguage(name)
    const restoredEdit = Boolean(snapshot?.dirty)
    const text = (snapshot && restoreText(snapshot)) ?? opened?.text ?? ''
    const length = text.length
    const large = Math.max(length, opened?.bytes ?? 0) >= largeText
    const state = EditorState.create({
      doc: text,
      selection: { anchor: Math.min(length, snapshot?.anchor ?? 0), head: Math.min(length, snapshot?.head ?? 0) },
      extensions: [
        history(), drawSelection(), cursorMotion, smoothScroll, highlightActiveLine(), highlightActiveLineGutter(),
        EditorState.allowMultipleSelections.of(true), indentUnit.of('  '),
        vimMode.of(this.settings.vim ? vim() : []), options.of(optionExtensions(this.settings, large)),
        theme.of(this.settings.theme === 'dark' ? darkTheme : []),
        scrollMotion.of(scrollAnimationDuration.of(this.settings.scrollAnimationMs)),
        syntax.of([]), softTheme, syntaxHighlighting(highlighting),
        search({ top: false }), keymap.of([...searchKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
        Prec.highest(EditorView.inputHandler.of((view, _from, _to, _text, insert) => {
          const mode = getCM(view)?.state.vim
          if (!view.compositionStarted || !mode || mode.insertMode) return false
          view.dispatch(insert())
          return true
        })),
        translation.of(editorLabels(this.settings)),
      ],
    })
    const revision = restoredEdit ? snapshot?.revision ?? null : opened?.revision ?? snapshot?.revision ?? null
    const originalMatches = Boolean(opened && opened.revision === revision)
    const format = (restoredEdit ? snapshot?.format : opened?.format ?? snapshot?.format) ?? defaultFormat
    const tab: Tab = {
      id, name, path, dirty: restoredEdit, format, language: knownLanguage,
      external: Boolean(path && (!opened || restoredEdit && !originalMatches)),
    }
    const saved = restoredEdit
      ? originalMatches && opened ? Text.of(opened.text.split('\n')) : Text.empty
      : state.doc
    this.buffers.set(id, {
      tab, state, saved, savedFormat: restoredEdit ? snapshot?.savedFormat ?? format : format, revision, large,
      unknownBase: restoredEdit && path !== null && !originalMatches,
      autoLanguage: snapshot?.autoLanguage ?? true,
    })
    this.tabs = [...this.tabs, tab]
    this.publishTabs()
    this.configureSyntax(id)
    return id
  }

  snapshot(): SavedTab[] {
    return this.tabs.flatMap(tab => {
      const buffer = this.buffers.get(tab.id)
      if (!buffer) return []
      const { anchor, head } = buffer.state.selection.main
      return [{
        path: tab.path, name: tab.name, format: tab.format, savedFormat: buffer.savedFormat,
        language: tab.language, autoLanguage: buffer.autoLanguage, revision: buffer.revision,
        ...backupText(tab.dirty || !tab.path ? buffer.state.doc.toString() : null),
        dirty: tab.dirty, anchor, head,
      }]
    })
  }

  close(id: string) {
    this.buffers.delete(id)
    this.tabs = this.tabs.filter(tab => tab.id !== id)
    this.publishTabs()
  }

  reorder(id: string, before: string) {
    const tab = this.buffers.get(id)?.tab
    const to = this.tabs.findIndex(item => item.id === before)
    if (!tab || to === -1 || id === before) return
    const next = this.tabs.filter(item => item.id !== id)
    next.splice(to, 0, tab)
    this.tabs = next
    this.publishTabs()
  }

  markSaved(id: string, path: string, revision: string, saved: Text, format: Format) {
    const buffer = this.buffers.get(id)
    if (!buffer) return
    buffer.unknownBase = false
    buffer.saved = saved
    buffer.savedFormat = format
    buffer.revision = revision
    const name = fileName(path)
    const previousLanguage = buffer.tab.language
    const language = buffer.autoLanguage ? detectLanguage(name) : previousLanguage
    this.updateTab(buffer, {
      path, name, language, external: false,
      dirty: !buffer.state.doc.eq(saved) || !sameFormat(buffer.tab.format, format),
    })
    if (previousLanguage !== language) this.configureSyntax(id)
  }

  markExternal(id: string, external: boolean) {
    const buffer = this.buffers.get(id)
    if (buffer && Boolean(buffer.tab.external) !== external) this.updateTab(buffer, { external })
  }

  reload(id: string, opened: Opened) {
    const buffer = this.buffers.get(id)
    if (!buffer || buffer.tab.dirty) return
    const { text, format, revision } = opened
    const head = Math.min(text.length, buffer.state.selection.main.head)
    buffer.large = opened.bytes >= largeText
    this.dispatch(id, {
      changes: { from: 0, to: buffer.state.doc.length, insert: text },
      selection: { anchor: head },
      effects: options.reconfigure(optionExtensions(this.settings, buffer.large)),
      annotations: Transaction.addToHistory.of(false),
    })
    this.updateTab(buffer, { format })
    this.markSaved(id, opened.path, revision, buffer.state.doc, format)
    this.configureSyntax(id)
  }

  relocate(source: string, target: string) {
    for (const [id, buffer] of this.buffers) {
      const oldPath = buffer.tab.path
      if (!oldPath || !isDescendant(source, oldPath)) continue
      const path = target + oldPath.slice(source.length)
      const name = fileName(path)
      const language = buffer.autoLanguage ? detectLanguage(name) : buffer.tab.language
      this.updateTab(buffer, { path, name, language, external: false })
      this.configureSyntax(id)
    }
  }

  jump(id: string, line: number) {
    const buffer = this.buffers.get(id)
    if (!buffer) return
    const position = buffer.state.doc.line(Math.min(buffer.state.doc.lines, Math.max(1, line))).from
    this.dispatch(id, { selection: { anchor: position }, effects: EditorView.scrollIntoView(position, { y: 'center' }) })
  }

  changeFormat(id: string, format: Format) {
    const buffer = this.buffers.get(id)
    if (!buffer) return
    this.updateTab(buffer, { format, dirty: buffer.unknownBase || !buffer.state.doc.eq(buffer.saved) || !sameFormat(format, buffer.savedFormat) })
  }

  changeLanguage(id: string, language: string) {
    const buffer = this.buffers.get(id)
    if (!buffer) return
    buffer.autoLanguage = false
    this.updateTab(buffer, { language })
    this.configureSyntax(id)
  }

  private configureSyntax(id: string) {
    const buffer = this.buffers.get(id)
    if (!buffer || buffer.large || buffer.tab.language === plainText) {
      if (buffer) this.dispatch(id, { effects: syntax.reconfigure([]) })
      return
    }
    const language = buffer.tab.language
    void loadLanguage(language).then(extension => {
      if (this.buffers.get(id)?.tab.language === language) {
        this.dispatch(id, { effects: syntax.reconfigure(extension) })
      }
    }).catch(this.onError)
  }

  configure(settings: Settings) {
    const previous = this.settings
    this.settings = settings
    if (settings.insertEscape !== this.insertEscape) {
      if (this.insertEscape) Vim.unmap(this.insertEscape, 'insert')
      this.insertEscape = settings.insertEscape
      if (this.insertEscape) Vim.map(this.insertEscape, '<Esc>', 'insert')
    }
    if (settings.exAliases !== previous.exAliases || this.exMappings.length === 0) {
      for (const alias of this.exMappings) Vim.unmap(alias, '')
      this.exMappings = exEntries.flatMap(([id, item]) => {
        const alias = settings.exAliases[id]
        if (!alias) return []
        Vim.map(alias, item.command, '')
        return [alias]
      })
    }
    for (const [id, buffer] of this.buffers) {
      const effects = []
      if (previous.locale !== settings.locale) {
        effects.push(translation.reconfigure(editorLabels(settings)))
        if (!buffer.tab.path) {
          const name = untitledName(buffer.tab.name)
          if (name !== buffer.tab.name) this.updateTab(buffer, { name })
        }
      }
      if (previous.vim !== settings.vim) effects.push(vimMode.reconfigure(settings.vim ? vim() : []))
      if (previous.wrap !== settings.wrap || previous.numbers !== settings.numbers) {
        effects.push(options.reconfigure(optionExtensions(settings, buffer.large)))
      }
      if (previous.scrollAnimationMs !== settings.scrollAnimationMs) {
        effects.push(scrollMotion.reconfigure(scrollAnimationDuration.of(settings.scrollAnimationMs)))
      }
      if (previous.theme !== settings.theme) effects.push(theme.reconfigure(settings.theme === 'dark' ? darkTheme : []))
      if (effects.length) this.dispatch(id, { effects })
    }
    this.refreshStatus()
  }

  setActive(view: EditorView, id: string) {
    this.view = view
    this.current = id
    this.refreshStatus()
  }

  attach(view: EditorView, id: string, handleEx: (action: ExAction) => void) {
    const buffer = this.buffers.get(id)
    if (!buffer) return
    this.mounts.set(view, id)
    exHandlers.set(view, handleEx)
    view.setState(buffer.state)
    this.observeVim(view)
    const head = buffer.state.selection.main.head
    if (head) view.dispatch({ effects: EditorView.scrollIntoView(head) })
  }

  detach(view: EditorView) {
    this.mounts.delete(view)
    exHandlers.delete(view)
    statusByView.delete(view)
    if (this.view === view) this.view = undefined
  }

  private observeVim(view: EditorView) {
    const cm = getCM(view)
    if (!cm || !this.settings.vim) return
    const refresh = () => { if (view === this.view) this.refreshStatus() }
    const old = statusByView.get(view)
    if (old) {
      cm.off('vim-mode-change', old)
      cm.off('dialog', old)
    }
    statusByView.set(view, refresh)
    cm.on('vim-mode-change', refresh)
    cm.on('dialog', refresh)
    cm.off('vim-keypress', this.clipboard.afterKey)
    cm.on('vim-keypress', this.clipboard.afterKey)
  }

  update(view: EditorView, transactions: readonly Transaction[]) {
    const id = this.mounts.get(view)
    if (id) this.apply(id, transactions, view)
    else view.update(transactions)
  }

  dispatch(id: string, spec: TransactionSpec) {
    const buffer = this.buffers.get(id)
    if (buffer) this.apply(id, [buffer.state.update(spec)])
  }

  private apply(id: string, transactions: readonly Transaction[], origin?: EditorView) {
    const buffer = this.buffers.get(id)
    const state = transactions.at(-1)?.state
    if (!buffer || !state) return
    buffer.state = state
    for (const [view, mounted] of this.mounts) {
      if (mounted !== id) continue
      const oldVim = getCM(view)
      view.update(transactions)
      if (oldVim !== getCM(view)) this.observeVim(view)
    }
    if (transactions.some(tr => tr.docChanged)) {
      const dirty = buffer.unknownBase || !state.doc.eq(buffer.saved) || !sameFormat(buffer.tab.format, buffer.savedFormat)
      if (dirty !== buffer.tab.dirty) this.updateTab(buffer, { dirty })
    }
    if (transactions.some(tr => tr.docChanged || tr.selection)) this.publishChanges()
    if (!origin || origin === this.view || this.current === id) this.refreshStatus()
  }

  refreshStatus() {
    const buffer = this.current ? this.buffers.get(this.current) : undefined
    const head = buffer?.state.selection.main.head ?? 0
    const line = buffer?.state.doc.lineAt(head)
    const next = {
      mode: currentMode(this.view, this.settings),
      line: line?.number ?? 1,
      column: line ? head - line.from + 1 : 1,
      percent: buffer?.state.doc.length ? Math.floor(head * 100 / buffer.state.doc.length) : 0,
    }
    if (next.mode === this.status.mode && next.line === this.status.line
      && next.column === this.status.column && next.percent === this.status.percent) return
    this.status = next
    for (const listener of this.statusListeners) listener()
  }
}
