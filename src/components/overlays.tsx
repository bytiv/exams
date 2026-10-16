// Dialogs (confirm / prompt), toasts, and a small dropdown menu.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CircleAlert, CircleCheck, X } from 'lucide-react'
import { Button, cx, inputClass } from './ui.tsx'

type ConfirmOptions = { title: string; message?: ReactNode; confirmLabel?: string; danger?: boolean }
type PromptOptions = { title: string; label?: string; initial?: string; placeholder?: string; confirmLabel?: string; multiline?: boolean }
type Toast = { id: number; message: string; tone: 'info' | 'error'; action?: { label: string; run: () => void } }

type Ui = {
  confirm: (o: ConfirmOptions) => Promise<boolean>
  prompt: (o: PromptOptions) => Promise<string | null>
  toast: (message: string, opts?: { tone?: Toast['tone']; action?: Toast['action'] }) => void
}

const UiContext = createContext<Ui | null>(null)

export function useUi() {
  const ui = useContext(UiContext)
  if (!ui) throw new Error('useUi outside UiProvider')
  return ui
}

type Pending =
  | { kind: 'confirm'; options: ConfirmOptions; resolve: (v: boolean) => void }
  | { kind: 'prompt'; options: PromptOptions; resolve: (v: string | null) => void }

export function UiProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])

  const confirm = useCallback(
    (options: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ kind: 'confirm', options, resolve })),
    [],
  )
  const prompt = useCallback(
    (options: PromptOptions) => new Promise<string | null>((resolve) => setPending({ kind: 'prompt', options, resolve })),
    [],
  )
  const toast = useCallback<Ui['toast']>((message, opts) => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, message, tone: opts?.tone ?? 'info', action: opts?.action }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), opts?.action ? 8000 : 4000)
  }, [])

  const close = (value: boolean | string | null) => {
    if (!pending) return
    if (pending.kind === 'confirm') pending.resolve(Boolean(value))
    else pending.resolve(typeof value === 'string' ? value : null)
    setPending(null)
  }

  return (
    <UiContext.Provider value={{ confirm, prompt, toast }}>
      {children}
      {pending && <PendingDialog pending={pending} onClose={close} />}
      <div className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cx(
              'pointer-events-auto flex max-w-md animate-sheet items-center gap-2.5 rounded-2xl px-4 py-3 text-sm font-medium shadow-lift',
              t.tone === 'error' ? 'bg-bad text-white' : 'bg-ink text-bg',
            )}
          >
            {t.tone === 'error' ? <CircleAlert className="size-4 shrink-0" /> : <CircleCheck className="size-4 shrink-0 text-good" />}
            <span>{t.message}</span>
            {t.action && (
              <button
                className="font-semibold underline underline-offset-2"
                onClick={() => {
                  t.action!.run()
                  setToasts((all) => all.filter((x) => x.id !== t.id))
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </UiContext.Provider>
  )
}

function PendingDialog({ pending, onClose }: { pending: Pending; onClose: (v: boolean | string | null) => void }) {
  const [value, setValue] = useState(pending.kind === 'prompt' ? (pending.options.initial ?? '') : '')
  const o = pending.options
  const isPrompt = pending.kind === 'prompt'
  const danger = pending.kind === 'confirm' && pending.options.danger
  const label = o.confirmLabel ?? (isPrompt ? 'Save' : 'OK')
  return (
    <Dialog open title={o.title} onClose={() => onClose(isPrompt ? null : false)}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          onClose(isPrompt ? value : true)
        }}
      >
        {pending.kind === 'confirm' && pending.options.message && (
          <div className="text-sm text-muted">{pending.options.message}</div>
        )}
        {pending.kind === 'prompt' && (
          <label className="block space-y-1.5">
            {pending.options.label && <span className="text-sm font-medium">{pending.options.label}</span>}
            {pending.options.multiline ? (
              <textarea
                autoFocus
                dir="auto"
                rows={3}
                className={inputClass}
                value={value}
                placeholder={pending.options.placeholder}
                onChange={(e) => setValue(e.target.value)}
              />
            ) : (
              <input
                autoFocus
                dir="auto"
                className={inputClass}
                value={value}
                placeholder={pending.options.placeholder}
                onChange={(e) => setValue(e.target.value)}
              />
            )}
          </label>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={() => onClose(isPrompt ? null : false)}>Cancel</Button>
          <Button type="submit" variant={danger ? 'danger' : 'primary'} autoFocus={!isPrompt}>
            {label}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

export function Dialog({
  open,
  title,
  onClose,
  children,
  wide,
}: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      // On a phone the dialog is a sheet that rises from the bottom; on wider screens it's a centered card.
      className={cx(
        'w-full max-w-none rounded-t-[28px] border border-line bg-surface p-0 text-ink shadow-lift max-sm:mb-0 max-sm:mt-auto sm:m-auto sm:w-[calc(100%-2rem)] sm:rounded-[28px]',
        wide ? 'sm:max-w-2xl' : 'sm:max-w-md',
      )}
    >
      <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-line sm:hidden" aria-hidden />
      <div className="flex items-center justify-between px-5 pb-2 pt-3 sm:pt-5">
        <h2 className="text-lg font-bold tracking-tight">{title}</h2>
        <button onClick={onClose} className="rounded-full bg-sunken p-1.5 text-muted transition hover:text-ink active:scale-90" aria-label="Close">
          <X className="size-4" />
        </button>
      </div>
      <div className="max-h-[80dvh] overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2">{children}</div>
    </dialog>
  )
}

/**
 * A dropdown of actions. It's drawn on top of the whole page (a portal), so cards that have their own layer
 * (animations, hover lifts) can't cover it, and it opens upward when there's no room below.
 */
export function Menu({ trigger, children }: { trigger: ReactNode; children: ReactNode }) {
  const [place, setPlace] = useState<{ right: number; top?: number; bottom?: number } | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const open = place !== null
  useEffect(() => {
    if (!open) return
    const close = () => setPlace(null)
    const onDown = (e: Event) => !panel.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node) && close()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open])
  const toggle = () => {
    if (open || !button.current) return setPlace(null)
    const r = button.current.getBoundingClientRect()
    const right = Math.max(8, innerWidth - r.right)
    setPlace(innerHeight - r.bottom < 280 && r.top > 280 ? { right, bottom: innerHeight - r.top + 6 } : { right, top: r.bottom + 6 })
  }
  return (
    <div className="relative" onClick={(e) => e.preventDefault()}>
      <button
        ref={button}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          toggle()
        }}
        className="rounded-full p-2 text-muted transition hover:bg-sunken hover:text-ink active:scale-90"
        aria-label="Actions"
        aria-expanded={open}
      >
        {trigger}
      </button>
      {place &&
        createPortal(
          <div
            ref={panel}
            style={place}
            className={cx(
              'fixed z-50 min-w-52 animate-[menu_0.22s_var(--ease-out-expo)] rounded-2xl border border-line bg-surface p-1.5 text-ink shadow-lift',
              place.bottom !== undefined ? 'origin-bottom-right' : 'origin-top-right',
            )}
            onClick={(e) => {
              e.stopPropagation()
              setPlace(null)
            }}
          >
            {children}
          </div>,
          document.body,
        )}
    </div>
  )
}

export function MenuItem({ onClick, children, danger }: { onClick: () => void; children: ReactNode; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={cx(
        'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-sm font-medium transition hover:bg-sunken',
        danger && 'text-bad',
      )}
    >
      {children}
    </button>
  )
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="px-3 pb-1 pt-2 text-xs font-medium uppercase tracking-wide text-muted">{children}</div>
}
