import { Facet, Prec } from '@codemirror/state'
import { EditorView, ViewPlugin } from '@codemirror/view'
import type { ViewUpdate } from '@codemirror/view'
import { getCM, Vim } from '@replit/codemirror-vim'

export const scrollAnimationDuration = Facet.define<number, number>({
  combine: values => values[0] ?? 0,
})

type ScrollAnimation = {
  from: number
  to: number
  started: number
  duration: number
  cursor?: number
}

class SmoothScroll {
  private readonly scroller: HTMLElement
  private readonly window: Window
  private readonly reducedMotion: MediaQueryList
  private animation: ScrollAnimation | undefined
  private frame: number | undefined
  private handlingVimScroll = false

  constructor(private readonly view: EditorView) {
    this.scroller = view.scrollDOM
    this.window = view.dom.ownerDocument.defaultView ?? window
    this.reducedMotion = this.window.matchMedia('(prefers-reduced-motion: reduce)')
    this.scroller.addEventListener('wheel', this.wheel, { passive: false })
    this.scroller.addEventListener('pointerdown', this.cancel)
    this.scroller.addEventListener('touchstart', this.cancel, { passive: true })
  }

  private duration() {
    return this.reducedMotion.matches ? 0 : this.view.state.facet(scrollAnimationDuration)
  }

  private clamp(top: number) {
    return Math.max(0, Math.min(top, this.scroller.scrollHeight - this.scroller.clientHeight))
  }

  private start(to: number, duration: number, cursor?: number) {
    const from = this.scroller.scrollTop
    if (Math.abs(to - from) < 1) {
      this.cancel()
      return
    }
    this.animation = { from, to, started: this.window.performance.now(), duration, cursor }
    this.frame ??= this.window.requestAnimationFrame(this.tick)
  }

  private tick = (time: number) => {
    this.frame = undefined
    const animation = this.animation
    if (!animation) return

    const progress = this.duration() === 0 ? 1 : Math.max(0, Math.min(1, (time - animation.started) / animation.duration))
    const weight = 1 - (1 - progress) ** 3
    this.scroller.scrollTop = animation.from + (animation.to - animation.from) * weight
    if (progress < 1) {
      this.frame = this.window.requestAnimationFrame(this.tick)
    } else {
      this.animation = undefined
      if (animation.cursor !== undefined && this.view.state.selection.main.head === animation.cursor) {
        this.view.dispatch({ scrollIntoView: true })
      }
    }
  }

  cancel = () => {
    if (this.frame !== undefined) this.window.cancelAnimationFrame(this.frame)
    this.frame = undefined
    this.animation = undefined
  }

  private wheel = (event: WheelEvent) => {
    const duration = this.duration()
    const { deltaMode, deltaX, deltaY } = event
    // Fine pixel deltas already follow the device's native momentum.
    const fine = deltaMode === WheelEvent.DOM_DELTA_PIXEL && (Math.abs(deltaY) < 48 || !Number.isInteger(deltaY))
    if (!duration || !event.cancelable || event.defaultPrevented || event.ctrlKey || event.metaKey
      || event.shiftKey || event.altKey || deltaX !== 0 || !deltaY || fine) {
      this.cancel()
      return
    }

    const unit = deltaMode === WheelEvent.DOM_DELTA_LINE ? this.view.defaultLineHeight
      : deltaMode === WheelEvent.DOM_DELTA_PAGE ? this.scroller.clientHeight : 1
    const top = this.scroller.scrollTop
    const queued = this.animation?.cursor === undefined ? this.animation?.to ?? top : top
    const base = Math.sign(queued - top) === Math.sign(deltaY) ? queued : top
    const target = this.clamp(base + deltaY * unit)
    if (Math.abs(target - top) < 1) {
      this.cancel()
      return
    }
    event.preventDefault()
    this.start(target, duration)
  }

  keydown(event: KeyboardEvent) {
    const duration = this.duration()
    const key = event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey
      && (event.key === 'd' || event.key === 'u') ? event.key : undefined
    const cm = key && duration ? getCM(this.view) : null
    const vim = cm?.state.vim
    if (!cm || !vim || vim.insertMode || cm.state.dialog || vim.inputState.operator
      || vim.inputState.keyBuffer.some(value => !/^[0-9]$/.test(value)) || this.view.compositionStarted || event.isComposing) {
      // A modifier key on its own does not interrupt an ongoing half-page scroll.
      if (!['Control', 'Alt', 'Meta', 'Shift'].includes(event.key)) this.cancel()
      return false
    }

    const top = this.scroller.scrollTop
    const queued = this.animation?.cursor !== undefined ? this.animation.to : top
    const nativeScroll = cm.scrollTo
    let requestedTop: number | undefined
    // Keep the Vim engine's motion, counts and selections. Capture only its vertical jump.
    cm.scrollTo = (x, y) => {
      if (x != null) nativeScroll.call(cm, x, null)
      if (y != null) requestedTop = y
    }
    this.handlingVimScroll = true
    try {
      const handled = Vim.multiSelectHandleKey(cm, `<C-${key}>`, 'user')
      if (handled && requestedTop !== undefined) {
        this.start(this.clamp(requestedTop + queued - top), duration, this.view.state.selection.main.head)
      } else this.cancel()
      return handled === true
    } finally {
      this.handlingVimScroll = false
      cm.scrollTo = nativeScroll
    }
  }

  ownsSelectionScroll(head: number) {
    return this.animation?.cursor === head
  }

  update(update: ViewUpdate) {
    if (this.handlingVimScroll) return
    if (update.docChanged || update.selectionSet || update.focusChanged && !this.view.hasFocus
      || update.startState.facet(scrollAnimationDuration) !== update.state.facet(scrollAnimationDuration)) this.cancel()
  }

  destroy() {
    this.cancel()
    this.scroller.removeEventListener('wheel', this.wheel)
    this.scroller.removeEventListener('pointerdown', this.cancel)
    this.scroller.removeEventListener('touchstart', this.cancel)
  }
}

const scrollPlugin = ViewPlugin.fromClass(SmoothScroll, {
  eventHandlers: {
    keydown(event) { return this.keydown(event) },
    compositionstart() { this.cancel() },
  },
})

export const smoothScroll = [
  Prec.highest(scrollPlugin),
  EditorView.scrollHandler.of((view, range, options) =>
    options.y === 'nearest' && view.plugin(scrollPlugin)?.ownsSelectionScroll(range.head) === true),
]
