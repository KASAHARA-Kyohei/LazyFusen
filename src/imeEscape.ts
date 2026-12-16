import { getCM, Vim } from '@replit/codemirror-vim'
import type { EditorView } from '@codemirror/view'

export function blockVimTextInput(view: EditorView) {
  const cm = getCM(view)
  const mode = cm?.state.vim
  return Boolean(mode && !mode.insertMode && !cm?.curOp?.isVimOp)
}

// WebView2 may report key="Process" and keyCode=229 even for Escape.
function isEscape(event: KeyboardEvent) {
  return (event.code === 'Escape' || event.key === 'Escape' || event.keyCode === 27)
    && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey
}

export function watchImeEscape(view: EditorView) {
  const content = view.contentDOM
  let pending: ReturnType<typeof getCM>
  let timer: number | undefined
  function cancel() {
    window.clearTimeout(timer)
    pending = null
  }
  function finish() {
    const cm = pending
    if (!cm || view.compositionStarted) return
    cancel()
    if (view.hasFocus && cm === getCM(view) && cm.state.vim?.insertMode && !cm.state.dialog) {
      Vim.multiSelectHandleKey(cm, '<Esc>', 'user')
    }
  }
  function afterComposition() {
    // Let CodeMirror flush the last DOM change before moving the Vim cursor.
    if (pending) timer = window.setTimeout(finish, 0)
  }
  function request(event: KeyboardEvent) {
    const cm = getCM(view)
    if (event.target !== content || !isEscape(event) || !cm?.state.vim?.insertMode || cm.state.dialog) return
    pending = cm
    if (!event.isComposing && !view.compositionStarted) finish()
    else if (!view.compositionStarted) afterComposition()
  }
  let handledElsewhere = false
  function rememberTarget(event: KeyboardEvent) {
    // Closing a dialog can return focus to the editor before keyup.
    handledElsewhere = isEscape(event) && event.target !== content
  }
  function release(event: KeyboardEvent) {
    // Some IMEs consume keydown and only expose the physical key on keyup.
    if (handledElsewhere) { handledElsewhere = false; return }
    if (isEscape(event) && event.target === content && !view.compositionStarted) {
      if (!pending) request(event)
      else finish()
    }
  }
  window.addEventListener('keydown', rememberTarget, true)
  content.addEventListener('keyup', release)
  content.addEventListener('compositionend', afterComposition)
  content.addEventListener('compositionstart', cancel)
  content.addEventListener('blur', cancel)
  return {
    request, cancel,
    destroy() {
      cancel()
      window.removeEventListener('keydown', rememberTarget, true)
      content.removeEventListener('keyup', release)
      content.removeEventListener('compositionend', afterComposition)
      content.removeEventListener('compositionstart', cancel)
      content.removeEventListener('blur', cancel)
    },
  }
}
