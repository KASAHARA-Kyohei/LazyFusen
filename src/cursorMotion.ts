import { ViewPlugin } from '@codemirror/view'
import type { EditorView, ViewUpdate } from '@codemirror/view'

const motionClass = 'cm-cursor-motion'

const clearMotion = (_event: Event, view: EditorView) => {
  view.dom.classList.remove(motionClass)
}

export const cursorMotion = ViewPlugin.fromClass(class {
  constructor(private readonly view: EditorView) {}

  update(update: ViewUpdate) {
    const { view, startState, state } = update
    if (!view.hasFocus || view.compositionStarted) {
      view.dom.classList.remove(motionClass)
      return
    }
    if (!update.transactions.length) return

    const from = startState.selection.main.head
    const to = state.selection.main.head
    if (from === to && !update.docChanged && !update.selectionSet) return
    if (from === to || update.transactions.some(transaction =>
      transaction.isUserEvent('select.pointer') || transaction.isUserEvent('input.type.compose'))) {
      view.dom.classList.remove(motionClass)
      return
    }

    const previousLine = startState.doc.lineAt(from)
    const nextLine = state.doc.lineAt(to)
    const lines = Math.abs(nextLine.number - previousLine.number)
    const columns = Math.abs((to - nextLine.from) - (from - previousLine.from))
    view.dom.classList.toggle(motionClass, lines <= 2 && columns <= 32)
  }

  destroy() {
    this.view.dom.classList.remove(motionClass)
  }
}, {
  eventHandlers: { compositionstart: clearMotion, pointerdown: clearMotion },
})
