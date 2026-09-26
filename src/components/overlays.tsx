// Dialogs (confirm / prompt), toasts, and a small dropdown menu.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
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
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cx(
              'pointer-events-auto flex max-w-md items-center gap-3 rounded-xl px-4 py-2.5 text-sm shadow-lg',
              t.tone === 'error' ? 'bg-bad text-white' : 'bg-ink text-bg',
            )}
          >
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
      className={cx(
        'm-auto w-[calc(100%-2rem)] rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl',
        wide ? 'max-w-2xl' : 'max-w-md',
      )}
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
        <h2 className="font-semibold">{title}</h2>
        <button onClick={onClose} className="rounded-lg p-1 text-muted hover:bg-sunken hover:text-ink" aria-label="Close">
          <X className="size-4" />
        </button>
      </div>
      <div className="max-h-[75dvh] overflow-y-auto p-5">{children}</div>
    </dialog>
  )
}

export function Menu({ trigger, children }: { trigger: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div ref={ref} className="relative" onClick={(e) => e.preventDefault()}>
      <button
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setOpen((o) => !o)
        }}
        className="rounded-lg p-1.5 text-muted hover:bg-sunken hover:text-ink"
        aria-label="Actions"
      >
        {trigger}
      </button>
      {open && (
        <div
          className="absolute end-0 top-full z-20 mt-1 min-w-48 rounded-xl border border-line bg-surface p-1 shadow-xl"
          onClick={(e) => {
            e.stopPropagation()
            setOpen(false)
          }}
        >
          {children}
        </div>
      )}
    </div>
  )
}

export function MenuItem({ onClick, children, danger }: { onClick: () => void; children: ReactNode; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={cx(
        'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm hover:bg-sunken',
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
