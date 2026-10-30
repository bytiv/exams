// Choosing a voice: a card per voice with a readable name and a ▶ that plays its pre-recorded sample
// (public/voice-samples/, made by scripts/voice-samples.mjs). Voices in the exam's language come first; the rest fold away.
import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Pause, Play } from 'lucide-react'
import { cx } from '../../components/ui.tsx'
import type { Voice } from '../../lib/schema.ts'

const ACCENTS: Record<string, string> = { a: 'American', b: 'British', f: 'French', en_US: 'American', en_GB: 'British', fr_FR: 'French' }
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** A readable name for a voice, e.g. `Emma` with `British · Female · Natural`. */
export function describeVoice(v: Voice): { name: string; details: string } {
  const kokoro = /^kokoro:([a-z])([fm])_(.+)$/.exec(v.id) // Kokoro: language, sex, name (bf_emma)
  if (kokoro) return { name: capital(kokoro[3]), details: [ACCENTS[kokoro[1]] ?? v.language, kokoro[2] === 'f' ? 'Female' : 'Male', 'Natural'].join(' · ') }
  const piper = /^([a-z]{2}_[A-Z]{2})-([^-]+)-/.exec(v.id) // Piper: locale, name, quality (en_US-lessac-medium)
  if (piper) return { name: capital(piper[2]), details: [ACCENTS[piper[1]] ?? v.language, 'Standard'].join(' · ') }
  return { name: v.label, details: v.language }
}

// Which voices have a sample (voice id → file), loaded once.
let samples: Promise<Record<string, string>> | null = null
const loadSamples = () =>
  (samples ??= fetch(`${import.meta.env.BASE_URL}voice-samples/index.json`).then(
    (r) => (r.ok ? r.json() : {}),
    () => ({}),
  ))

type Props = {
  voices: Voice[]
  value: string
  onChange: (id: string) => void
  /** The exam's language (`English`, `Arabic`): its voices come first. */
  language: string
  disabled?: boolean
}

export default function VoicePicker({ voices, value, onChange, language, disabled }: Props) {
  const [files, setFiles] = useState<Record<string, string>>({})
  const [playing, setPlaying] = useState<string | null>(null)
  const audio = useRef<HTMLAudioElement | null>(null)
  const chosen = voices.find((v) => v.id === value)
  const [others, setOthers] = useState(() => !!chosen && chosen.language !== language)

  useEffect(() => {
    loadSamples().then(setFiles)
    return () => audio.current?.pause() // stop the sample when the picker closes
  }, [])

  const play = (id: string) => {
    const el = (audio.current ??= new Audio())
    if (playing === id) {
      el.pause()
      return setPlaying(null)
    }
    el.src = `${import.meta.env.BASE_URL}voice-samples/${files[id]}`
    el.onended = el.onerror = () => setPlaying(null)
    setPlaying(id)
    el.play().catch(() => setPlaying(null))
  }

  const card = (v: Voice) => {
    const { name, details } = describeVoice(v)
    const selected = v.id === value
    return (
      <div key={v.id} className={cx('flex items-center gap-3 rounded-2xl border px-3 py-2 transition', selected ? 'border-accent bg-accent-soft' : 'border-line hover:bg-sunken')}>
        <button
          type="button"
          onClick={() => play(v.id)}
          disabled={!files[v.id]}
          className={cx(
            'grid size-9 shrink-0 place-items-center rounded-full transition active:scale-90 disabled:opacity-40',
            playing === v.id ? 'bg-accent text-white' : 'bg-surface text-ink shadow-soft hover:text-accent',
          )}
          aria-label={`Hear ${name}`}
          title={files[v.id] ? 'Hear a sample' : 'No sample yet (node scripts/voice-samples.mjs)'}
        >
          {playing === v.id ? <Pause className="size-4 fill-current" /> : <Play className="ms-0.5 size-4 fill-current" />}
        </button>
        <button type="button" disabled={disabled} onClick={() => onChange(v.id)} className="flex min-w-0 flex-1 items-center gap-2 py-1 text-start">
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{name}</span>
            <span className="block truncate text-xs text-muted">{details}</span>
          </span>
          {selected && <Check className="size-4 shrink-0 text-accent" strokeWidth={3} />}
        </button>
      </div>
    )
  }

  const mine = voices.filter((v) => v.language === language)
  const rest = voices.filter((v) => v.language !== language)
  return (
    <div className="space-y-2">
      {mine.map(card)}
      {rest.length > 0 && (
        <>
          <button type="button" onClick={() => setOthers(!others)} className="flex items-center gap-1 px-1 text-xs font-medium text-muted hover:text-ink">
            <ChevronDown className={cx('size-3.5 transition', others && 'rotate-180')} />
            Other languages ({[...new Set(rest.map((v) => v.language))].join(', ')})
          </button>
          {others && rest.map(card)}
        </>
      )}
    </div>
  )
}
