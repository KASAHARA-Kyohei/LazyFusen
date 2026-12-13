import type { EditorView } from '@codemirror/view'
import { getCM, Vim } from '@replit/codemirror-vim'
import { readClipboard, writeClipboard } from './native'

// CodeMirror Vim shares registers across all views. A completed unnamed yank
// replaces register 0, even when two consecutive yanks contain the same text.
export class VimClipboard {
  private yank = Vim.getRegisterController().registers['0']
  private unnamed = Vim.getRegisterController().unnamedRegister.keyBuffer
  private local = false
  private writing = Promise.resolve()

  constructor(private report: (error: unknown) => void) {}

  preferSystem = () => { this.local = false }

  afterKey = () => {
    const { registers, unnamedRegister } = Vim.getRegisterController()
    if (this.unnamed !== unnamedRegister.keyBuffer) {
      this.unnamed = unnamedRegister.keyBuffer
      // Keep dd/p and x/p local without exporting deleted text.
      this.local = true
    }
    if (this.yank === registers['0']) return
    this.yank = registers['0']
    const yank = this.yank
    const text = yank.toString()
    this.local = false
    this.writing = this.writing.then(() => writeClipboard(text)).catch(error => {
      if (this.yank === yank) this.local = true
      this.report(error)
    })
  }

  keydown(event: KeyboardEvent, view: EditorView) {
    const key = event.key
    if ((key !== 'p' && key !== 'P') || event.ctrlKey || event.altKey || event.metaKey || this.local) return false
    const cm = getCM(view)
    const vim = cm?.state.vim
    if (!cm || !vim || vim.insertMode || !view.hasFocus || event.target !== view.contentDOM) return false
    const input = vim.inputState
    if (input.operator || input.keyBuffer.some(key => !/^[0-9]$/.test(key)) || input.registerName) return false
    const { doc, selection } = view.state
    void this.writing.then(readClipboard).then(value => {
      if (!view.hasFocus || getCM(view) !== cm || cm.state.vim?.inputState !== input ||
          view.state.doc !== doc || !view.state.selection.eq(selection) || view.compositionStarted) return
      const text = value.replace(/\r\n?/g, '\n')
      const register = Vim.getRegisterController().unnamedRegister
      if (register.toString() !== text) register.setText(text, text.endsWith('\n'))
      this.unnamed = register.keyBuffer
      Vim.multiSelectHandleKey(cm, key, 'user')
      this.afterKey()
    }).catch(this.report)
    return true
  }
}
