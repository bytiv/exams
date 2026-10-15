// Makes audio with a voice from the local voice server (local app only): the lesson (pages and quick checks)
// or the questions, one recording at a time so progress shows.
import { useEffect, useState } from 'react'
import { AudioLines, CircleAlert } from 'lucide-react'
import { Dialog } from '../../components/overlays.tsx'
import { Button, ProgressBar, Spinner, cx, inputClass } from '../../components/ui.tsx'
import { api } from '../../lib/api.ts'
import type { AudioClip, ExamAudio, Lang, Voice } from '../../lib/schema.ts'

export const LANGUAGE: Record<Lang, string> = { ar: 'Arabic', en: 'English' }

// The last voice is remembered per lesson language, so Arabic and English lessons each keep their own.
export const remember = (key: string, value?: string) => {
  try {
    if (value === undefined) return localStorage.getItem(key)
    localStorage.setItem(key, value)
  } catch {
    // storage blocked
  }
  return null
}

export function defaultVoice(voices: Voice[], lang: Lang) {
  const saved = remember(`exams:voice:${lang}`)
  if (saved && voices.some((v) => v.id === saved)) return saved
  return (voices.find((v) => v.language === LANGUAGE[lang]) ?? voices[0])?.id ?? ''
}

/** One recording to make: what it is (for the progress line) and how. */
export type AudioJob = { label: string; run: (voice: string, speaker: string | null) => Promise<{ audio: ExamAudio | null }> }

type Props = {
  title: string
  description: string
  lang: Lang
  /** A recording already made, to say which voice reads it now. */
  used?: AudioClip | null
  jobs: AudioJob[]
  onClose: () => void
  onMade: (audio: ExamAudio | null) => void
}

export default function AudioSheet({ title, description, lang, used, jobs, onClose, onMade }: Props) {
  const [voices, setVoices] = useState<Voice[] | null>(null)
  const [voice, setVoice] = useState('')
  const [speaker, setSpeaker] = useState('')
  const [done, setDone] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const chosen = voices?.find((v) => v.id === voice)

  useEffect(() => {
    api.voices().then(
      (list) => {
        setVoices(list)
        setVoice(defaultVoice(list, lang))
      },
      (e: Error) => setError(e.message),
    )
  }, [lang])

  useEffect(() => {
    if (!chosen?.speakers.length) return setSpeaker('')
    const saved = remember(`exams:speaker:${chosen.id}`)
    setSpeaker(saved && chosen.speakers.includes(saved) ? saved : chosen.speakers[0])
  }, [chosen])

  const pick = (id: string) => {
    setVoice(id)
    remember(`exams:voice:${lang}`, id)
  }

  const make = async () => {
    setError(null)
    setDone(0)
    let audio: ExamAudio | null = null
    try {
      for (let i = 0; i < jobs.length; i++) {
        audio = (await jobs[i].run(voice, speaker || null)).audio
        setDone(i + 1)
      }
      onMade(audio)
    } catch (e) {
      setError((e as Error).message)
      setDone(null)
    }
  }

  // All voices, grouped by language, the exam's language first.
  const groups = new Map<string, Voice[]>()
  for (const v of [...(voices ?? [])].sort((a, b) => Number(b.language === LANGUAGE[lang]) - Number(a.language === LANGUAGE[lang])))
    groups.set(v.language, [...(groups.get(v.language) ?? []), v])
  const busy = done !== null

  return (
    <Dialog open title={title} onClose={onClose}>
      <div className="space-y-5">
        <p className="text-sm text-muted">{description}</p>

        {!voices && !error && (
          <div className="flex items-center gap-2 text-sm text-muted">
            <Spinner /> Asking the voice server for its voices…
          </div>
        )}

        {voices && (
          <div className="space-y-3">
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold">Voice</span>
              <select className={inputClass} value={voice} onChange={(e) => pick(e.target.value)} disabled={busy}>
                {[...groups].map(([language, list]) => (
                  <optgroup key={language} label={language}>
                    {list.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            {!!chosen?.speakers.length && (
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold">Speaker</span>
                <select
                  className={inputClass}
                  value={speaker}
                  disabled={busy}
                  onChange={(e) => {
                    setSpeaker(e.target.value)
                    remember(`exams:speaker:${chosen.id}`, e.target.value)
                  }}
                >
                  {chosen.speakers.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            )}
            {chosen && chosen.language !== LANGUAGE[lang] && (
              <p className="text-xs text-warn">This exam is in {LANGUAGE[lang]}, and this voice speaks {chosen.language}.</p>
            )}
            {used && !busy && (
              <p className="text-xs text-muted">
                Now read by {voices.find((v) => v.id === used.voice)?.label ?? used.voice}. Making it again replaces it.
              </p>
            )}
          </div>
        )}

        {busy && (
          <div className="space-y-2">
            <ProgressBar value={((done ?? 0) / jobs.length) * 100} />
            <p className="text-sm text-muted">
              Reading {jobs[Math.min(done ?? 0, jobs.length - 1)]?.label} ({Math.min((done ?? 0) + 1, jobs.length)} of {jobs.length})…
            </p>
          </div>
        )}

        {error && (
          <p className="flex items-start gap-2 rounded-2xl bg-bad-soft px-3.5 py-3 text-sm text-bad">
            <CircleAlert className="mt-0.5 size-4 shrink-0" /> {error}
          </p>
        )}

        <Button variant="primary" size="lg" className={cx('w-full')} disabled={!voice || busy} onClick={make}>
          {busy ? <Spinner /> : <AudioLines className="size-5" />} {used ? 'Make it again with this voice' : 'Make the audio'}
        </Button>
      </div>
    </Dialog>
  )
}
