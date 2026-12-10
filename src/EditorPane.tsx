import { EditorView } from '@codemirror/view'
import { getCM, Vim } from '@replit/codemirror-vim'
import { useLayoutEffect, useRef } from 'react'
import { composing } from './editor'
import type { ExAction, Workspace } from './editor'

export function EditorPane({ id, workspace, activate, onEx, autoInsert, onEditorKey }: {
  id: string
  workspace: Workspace
  activate: (view: EditorView) => void
  onEx: (action: ExAction) => void
  autoInsert?: boolean
  onEditorKey?: (event: KeyboardEvent, view: EditorView) => boolean
}) {
  const host = useRef<HTMLDivElement>(null)
  const callbacks = useRef({ activate, onEx, onEditorKey, autoInsert })
  callbacks.current = { activate, onEx, onEditorKey, autoInsert }
  const editor = useRef<EditorView | null>(null)

  useLayoutEffect(() => {
    const parent = host.current
    if (!parent) return
    const view = new EditorView({
      parent,
      dispatchTransactions: (transactions, origin) => workspace.update(origin, transactions),
    })
    editor.current = view
    const focus = () => callbacks.current.activate(view)
    const key = (event: KeyboardEvent) => {
      if (composing(event)) {
        // Keep the browser's native IME action and skip the Vim key handler.
        event.stopImmediatePropagation()
      } else if (callbacks.current.onEditorKey?.(event, view)) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
    }
    parent.addEventListener('focusin', focus)
    parent.addEventListener('keydown', key, true)
    return () => {
      parent.removeEventListener('focusin', focus)
      parent.removeEventListener('keydown', key, true)
      workspace.detach(view)
      view.destroy()
      editor.current = null
    }
  }, [workspace])

  useLayoutEffect(() => {
    const view = editor.current
    if (!view) return
    workspace.attach(view, id, action => callbacks.current.onEx(action))
    if (callbacks.current.autoInsert) {
      const cm = getCM(view)
      if (cm) Vim.handleKey(cm, 'i', 'user')
    }
    view.focus()
    callbacks.current.activate(view)
  }, [id, workspace])

  return <div ref={host} className="editor-host" />
}
