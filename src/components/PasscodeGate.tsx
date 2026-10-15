// A small code to get in (low security on purpose: it keeps casual visitors out of the public page, nothing more;
// the exams are still in the page source). Once entered, a cookie remembers it for a year on this browser.
// Only a fingerprint of the code is in the source. To change the code, put the new fingerprint below:
//   node -e "console.log(require('crypto').createHash('sha256').update('exams-app:' + 'NEWCODE').digest('hex'))"
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { GraduationCap } from 'lucide-react'
import { cx } from './ui.tsx'

const CODE_HASH = '14de2bf5c8100924b8ad13fe763b99a9ceda492e73c9ec841433f3332f4c819c'
const COOKIE = 'exams_pass'
const LENGTH = 4

async function fingerprint(code: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`exams-app:${code}`))
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const remembered = () => document.cookie.split('; ').some((c) => c === `${COOKIE}=${CODE_HASH}`)

export default function PasscodeGate({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(remembered)
  const [code, setCode] = useState('')
  const [wrong, setWrong] = useState(false)
  // Each wrong try remounts the boxes (not the field, which keeps the keyboard open) so the shake plays again.
  const [tries, setTries] = useState(0)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open || code.length < LENGTH) return
    let alive = true
    fingerprint(code).then((hash) => {
      if (!alive) return
      if (hash === CODE_HASH) {
        document.cookie = `${COOKIE}=${CODE_HASH}; max-age=${60 * 60 * 24 * 365}; path=/; SameSite=Lax`
        setOpen(true)
      } else {
        setWrong(true)
        setTries((t) => t + 1)
        setCode('')
        input.current?.focus()
      }
    })
    return () => {
      alive = false
    }
  }, [code, open])

  if (open) return children

  return (
    <div className="grid min-h-dvh place-items-center bg-bg px-6">
      <form className="w-full max-w-xs animate-rise text-center" onSubmit={(e) => e.preventDefault()} onClick={() => input.current?.focus()}>
        <span className="mx-auto grid size-16 place-items-center rounded-[20px] bg-linear-to-br from-[#7c7cf8] to-[#4f46e5] text-white shadow-[0_12px_28px_-10px_#4f46e5]">
          <GraduationCap className="size-8" />
        </span>
        <h1 className="mt-6 text-2xl font-bold tracking-tight">Enter the code</h1>
        <p className={cx('mt-1 text-sm', wrong ? 'text-bad' : 'text-muted')}>{wrong ? 'That’s not it. Try again.' : 'To open your exams.'}</p>

        {/* One field for typing and pasting; the boxes just show how many digits are in. */}
        <div className="relative mt-8">
          <div key={tries} className={cx('flex justify-center gap-3', tries > 0 && 'animate-[shake-x_0.4s]')}>
            {Array.from({ length: LENGTH }, (_, i) => (
              <span
                key={i}
                className={cx(
                  'grid size-14 place-items-center rounded-2xl border-2 bg-surface text-2xl font-bold transition-colors duration-200',
                  i < code.length ? 'border-accent' : i === code.length ? 'border-accent/50' : 'border-line',
                )}
              >
                {i < code.length && <span className="size-3 animate-pop rounded-full bg-ink" />}
              </span>
            ))}
          </div>
          <input
            ref={input}
            autoFocus
            inputMode="numeric"
            autoComplete="off"
            aria-label="Code"
            value={code}
            maxLength={LENGTH}
            onChange={(e) => {
              setWrong(false)
              setCode(e.target.value.replace(/\D/g, '').slice(0, LENGTH))
            }}
            className="absolute inset-0 size-full cursor-default opacity-0"
          />
        </div>
      </form>
    </div>
  )
}
