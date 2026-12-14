import { t } from './i18n'
import { FileCode2, FileText, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { FormEvent, PointerEvent, ReactNode } from 'react'
import type { Tab } from './editor'

export type MenuItem = { label: string; shortcut?: string; run: () => void; checked?: boolean; disabled?: boolean }
export type MenuGroup = { title: string; items: MenuItem[] }

export function MenuBar({ groups }: { groups: MenuGroup[] }) {
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    function dismiss(event: globalThis.PointerEvent) {
      if (event.target instanceof Node && !bar.current?.contains(event.target)) {
        const opened = bar.current?.querySelector('details[open]')
        opened?.removeAttribute('open')
      }
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      const opened = bar.current?.querySelector('details[open]')
      if (opened) {
        opened.removeAttribute('open')
        opened.querySelector('summary')?.focus()
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  return <div className="menu-bar" ref={bar}>
    {groups.map(group => <details key={group.title} name="main-menu">
      <summary>{group.title}</summary>
      <div className="menu-list">
        {group.items.map(item => <button key={item.label} type="button" disabled={item.disabled} aria-pressed={item.checked} onClick={event => {
          event.currentTarget.closest('details')?.removeAttribute('open')
          item.run()
        }}>
          <span>{item.checked === undefined ? '' : item.checked ? '✓ ' : '　'}{item.label}</span>
          {item.shortcut && <kbd>{item.shortcut}</kbd>}
        </button>)}
      </div>
    </details>)}
  </div>
}

export function TabStrip({ tabs, active, select, close, reorder }: {
  tabs: Tab[]; active: string; select: (id: string) => void; close: (id: string) => void;
  reorder: (id: string, target: string) => void
}) {
  const drag = useRef<{ id: string; last: string; start: number } | null>(null)
  function start(event: PointerEvent<HTMLButtonElement>, id: string) {
    if (event.button !== 0) return
    drag.current = { id, last: id, start: event.clientX }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    if (!drag.current || Math.abs(event.clientX - drag.current.start) < 8) return
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-tab]')?.dataset.tab
    if (target && target !== drag.current.last) {
      drag.current.last = target
      reorder(drag.current.id, target)
    }
  }
  return <div className="tab-strip" role="tablist" aria-label={t('ファイルタブ')}>
    {tabs.map((tab, index) => <div className="tab" data-tab={tab.id} data-active={tab.id === active} key={tab.id}>
      <button className="tab-select" role="tab" type="button" aria-selected={tab.id === active} title={tab.path ?? tab.name}
        onClick={() => select(tab.id)} onPointerDown={event => start(event, tab.id)} onPointerMove={move}
        onLostPointerCapture={() => { drag.current = null }}
        onKeyDown={event => {
          if (!event.altKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
          const next = tabs[index + (event.key === 'ArrowLeft' ? -1 : 1)]
          if (next) { event.preventDefault(); reorder(tab.id, next.id) }
        }}>
        {tab.language === 'Plain Text' ? <FileText size={14} /> : <FileCode2 size={14} />}
        <span>{tab.name}</span>
        {tab.dirty && <span className="dirty-dot" title={t('未保存')} aria-label={t('未保存')} />}
      </button>
      <button type="button" className="icon-button tab-close" aria-label={`${t('閉じる')} · ${tab.name}`} onClick={() => close(tab.id)}><X size={13} /></button>
    </div>)}
  </div>
}

export type DialogChoice = { value: string; label: string; primary?: boolean; danger?: boolean }
export type DialogSpec = {
  title: string; message?: string; choices: DialogChoice[]
  input?: { label: string; initial?: string; required?: boolean; placeholder?: string; selectTo?: number }
  details?: ReactNode
}

export function Modal({ title, className, children, cancel }: {
  title: string; className?: string; children: ReactNode; cancel: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
    const focused = element.querySelector<HTMLElement>('[data-autofocus]')
    focused?.focus()
    if (focused instanceof HTMLInputElement && focused.dataset.selectTo !== undefined) {
      focused.setSelectionRange(0, Number(focused.dataset.selectTo))
    }
  }, [])
  return <dialog ref={dialog} aria-label={title} className={className} onCancel={event => {
    event.preventDefault()
    cancel()
  }} onClick={event => { if (event.target === event.currentTarget) cancel() }}>{children}</dialog>
}

export function ConfirmDialog({ spec, resolve }: {
  spec: DialogSpec; resolve: (value: string, input?: string) => void
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const button = (event.nativeEvent as SubmitEvent).submitter
    const input = new FormData(event.currentTarget).get('value')?.toString()
    if (button instanceof HTMLButtonElement) resolve(button.value, input)
  }
  return <Modal title={spec.title} cancel={() => resolve('cancel')}>
    <form className="dialog-body" onSubmit={submit}>
      <h2>{spec.title}</h2>
      {spec.message && <p>{spec.message}</p>}
      {spec.details}
      {spec.input && <label>{spec.input.label}
        <input name="value" data-autofocus data-select-to={spec.input.selectTo} spellCheck={false}
          defaultValue={spec.input.initial} placeholder={spec.input.placeholder} required={spec.input.required} />
      </label>}
      <div className="dialog-actions">
        {spec.choices.map(choice => <button key={choice.value} value={choice.value} type={choice.value === 'cancel' ? 'button' : 'submit'}
          onClick={choice.value === 'cancel' ? () => resolve('cancel') : undefined}
          data-autofocus={!spec.input && choice.value === 'cancel' ? true : undefined}
          className={choice.danger ? 'danger' : choice.primary ? 'primary' : ''}>{choice.label}</button>)}
      </div>
    </form>
  </Modal>
}
