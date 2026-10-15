import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')
export { cx }

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'good' | 'ink'
type Size = 'sm' | 'md' | 'lg' | 'icon' | 'icon-lg'

/** Button styles, also for links that look like buttons. Every button gives a little under your finger. */
export const buttonClass = (variant: Variant = 'secondary', size: Size = 'md', className?: string) =>
  cx(
    'inline-flex select-none items-center justify-center gap-2 font-semibold transition-[transform,background-color,box-shadow,color,filter] duration-200 ease-out-expo',
    'active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45',
    size === 'sm' && 'h-9 rounded-xl px-3.5 text-sm',
    size === 'md' && 'h-11 rounded-2xl px-5 text-sm',
    size === 'lg' && 'h-14 rounded-2xl px-6 text-base',
    size === 'icon' && 'size-11 shrink-0 rounded-2xl',
    size === 'icon-lg' && 'size-14 shrink-0 rounded-2xl',
    variant === 'primary' && 'bg-accent text-white shadow-glow hover:brightness-110',
    variant === 'good' && 'bg-good text-white shadow-[0_10px_28px_-10px_var(--good)] hover:brightness-110',
    variant === 'secondary' && 'border border-line bg-surface text-ink shadow-soft hover:bg-sunken',
    variant === 'ghost' && 'text-muted hover:bg-sunken hover:text-ink',
    variant === 'danger' && 'bg-bad text-white hover:brightness-110',
    variant === 'ink' && 'bg-ink text-bg hover:opacity-90',
    className,
  )

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }

export function Button({ variant, size, className, ...props }: ButtonProps) {
  return <button type="button" {...props} className={buttonClass(variant, size, className)} />
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('rounded-3xl border border-line bg-surface shadow-soft', className)}>{children}</div>
}

type Tone = 'neutral' | 'accent' | 'good' | 'bad' | 'warn' | 'gold'
export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium',
        tone === 'neutral' && 'bg-sunken text-muted',
        tone === 'accent' && 'bg-accent-soft text-accent-ink',
        tone === 'good' && 'bg-good-soft text-good',
        tone === 'bad' && 'bg-bad-soft text-bad',
        tone === 'warn' && 'bg-warn-soft text-warn',
        tone === 'gold' && 'bg-[color-mix(in_oklab,var(--gold)_16%,var(--surface))] text-[color-mix(in_oklab,var(--gold)_75%,var(--ink))]',
        className,
      )}
    >
      {children}
    </span>
  )
}

/** A pill row where the highlight slides to the chosen option. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (v: T) => void
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [thumb, setThumb] = useState<{ left: number; top: number; width: number; height: number } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('[data-on="true"]')
    if (!el) return setThumb(null)
    const measure = () => setThumb({ left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(ref.current!)
    return () => ro.disconnect()
  }, [value, options.length])
  return (
    <div ref={ref} className={cx('relative inline-flex flex-wrap gap-1 rounded-2xl bg-sunken p-1', className)}>
      {thumb && (
        <span
          aria-hidden
          className="absolute rounded-xl bg-surface shadow-soft transition-all duration-300 ease-out-expo"
          style={{ left: thumb.left, top: thumb.top, width: thumb.width, height: thumb.height }}
        />
      )}
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          data-on={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'relative rounded-xl px-3.5 py-1.5 text-sm font-medium transition-colors duration-200',
            value === o.value ? 'text-ink' : 'text-muted hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** An on/off switch with a label and an optional hint. */
export function Switch({
  checked,
  onChange,
  label,
  hint,
  className,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: ReactNode
  hint?: ReactNode
  className?: string
}) {
  return (
    <label className={cx('flex cursor-pointer items-center gap-4', className)}>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-muted">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span
        aria-hidden
        className={cx(
          'relative h-7 w-12 shrink-0 rounded-full transition-colors duration-300 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent',
          checked ? 'bg-accent' : 'bg-line',
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 size-6 rounded-full bg-white shadow-md transition-[left] duration-300 ease-spring',
            checked ? 'left-[22px]' : 'left-0.5',
          )}
        />
      </span>
    </label>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-semibold">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted">{hint}</span>}
    </label>
  )
}

export const inputClass =
  'w-full rounded-2xl border border-line bg-surface px-3.5 py-2.5 text-sm outline-none transition placeholder:text-muted focus:border-accent focus:ring-4 focus:ring-accent/15'

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle className={cx('size-4 animate-spin', className)} />
}

export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex animate-rise flex-col items-center gap-3 rounded-3xl border border-dashed border-line px-6 py-14 text-center">
      <div className="text-5xl">{icon}</div>
      <div className="text-lg font-semibold">{title}</div>
      {children && <div className="max-w-md text-sm text-muted">{children}</div>}
    </div>
  )
}

/** Fills smoothly, with a soft light sweeping across while there's progress to show. */
export function ProgressBar({ value, className, tone = 'accent' }: { value: number; className?: string; tone?: 'accent' | 'good' | 'warn' }) {
  const pct = Math.min(100, Math.max(0, value))
  return (
    <div className={cx('h-2.5 overflow-hidden rounded-full bg-sunken', className)}>
      <div
        className={cx(
          'relative h-full overflow-hidden rounded-full transition-[width] duration-700 ease-spring',
          tone === 'accent' && 'bg-accent',
          tone === 'good' && 'bg-good',
          tone === 'warn' && 'bg-warn',
        )}
        style={{ width: `${pct}%` }}
      >
        {pct > 0 && pct < 100 && (
          <span className="absolute inset-y-0 left-0 w-1/3 animate-shine bg-linear-to-r from-transparent via-white/45 to-transparent" />
        )}
      </div>
    </div>
  )
}

/** A progress ring (Apple Fitness style). `value` is 0–100; children sit in the middle. */
export function Ring({
  value,
  size = 48,
  stroke = 5,
  className,
  color = 'var(--accent)',
  children,
}: {
  value: number
  size?: number
  stroke?: number
  className?: string
  color?: string
  children?: ReactNode
}) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const [shown, setShown] = useState(0)
  // Start empty and fill on mount, so the ring sweeps in.
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(Math.min(100, Math.max(0, value))))
    return () => cancelAnimationFrame(id)
  }, [value])
  return (
    <div className={cx('relative shrink-0', className)} style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="size-full -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} stroke="var(--sunken)" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          stroke={color}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - shown / 100)}
          className="transition-[stroke-dashoffset] duration-1000 ease-out-expo"
        />
      </svg>
      {children && <div className="absolute inset-0 grid place-items-center">{children}</div>}
    </div>
  )
}

/** Counts up from 0 to `to` (ease-out), for scores and stats. Jumps straight there with reduced motion. */
export function useCountUp(to: number, ms = 900) {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setN(to)
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms)
      setN(to * (1 - (1 - t) ** 3))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, ms])
  return n
}
