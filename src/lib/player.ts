// Plays exam audio and reports what's being read, so the page can highlight it. Two ways:
// - play(): a lesson page straight through, marking the segment the time falls in;
// - playSteps(): a question in screen order, stretch by stretch with pauses (see src/lib/speech.ts).
// One <audio> element for everything: browsers (iOS especially) only let an element play after a tap, and
// reusing it keeps that permission for later pages and questions.
import { useCallback, useEffect, useRef, useState } from 'react'
import { audioBase } from './data.tsx'
import type { AudioClip } from './schema.ts'
import type { Step } from './speech.ts'

/** Reading speed: 1×–2× in steps of 0.05, applied while playing (the voice keeps its pitch). Remembered per browser. */
export const SPEEDS = [1, 1.25, 1.5, 1.75, 2]
const SPEED_KEY = 'exams:speed'
const clampSpeed = (v: number) => Math.min(2, Math.max(1, Math.round(v * 20) / 20))
function savedSpeed() {
  try {
    const v = Number(localStorage.getItem(SPEED_KEY))
    return v ? clampSpeed(v) : 1
  } catch {
    return 1
  }
}

/**
 * Where a recording is served: from Azure in the published page (the container mirrors the audio folders),
 * from the dev server locally. `v` changes when it's re-recorded, so a cached old version is never played.
 */
export const audioUrl = (subject: string, exam: string, a: AudioClip) => {
  const path = `${encodeURIComponent(subject)}/audio/${encodeURIComponent(exam)}/${a.file}?v=${Date.parse(a.createdAt)}`
  return audioBase ? `${audioBase}/${path}` : `/data/subjects/${path}`
}

// Recordings fetched ahead of time (the next question, the next lesson page, the quick check), kept in memory
// so they start instantly and can jump anywhere. Keyed by URL, which carries the recording's version.
const ready = new Map<string, string>() // url → object URL of the downloaded file
const loading = new Set<string>()
const KEEP = 16

/** Starts downloading a recording so it plays without waiting. Safe to call again for the same URL. */
export function preload(url: string | null | undefined) {
  if (!url || ready.has(url) || loading.has(url)) return
  loading.add(url)
  fetch(url)
    .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
    .then((blob) => {
      ready.set(url, URL.createObjectURL(blob))
      // Keep the most recent few; drop older ones that nothing is playing.
      for (const [old, objectUrl] of ready) {
        if (ready.size <= KEEP) break
        if (playingUrl === old) continue
        URL.revokeObjectURL(objectUrl)
        ready.delete(old)
      }
    })
    .catch(() => {}) // not fatal: it then streams when played
    .finally(() => loading.delete(url))
}
let playingUrl: string | null = null

export type Player = {
  /** The page audio loaded now (its URL), whether it's playing, and the segment being read. */
  src: string | null
  playing: boolean
  /** Waiting for the audio to load (or buffer): nothing is highlighted until the voice actually starts. */
  loading: boolean
  active: number | null
  /** Plays `src` from segment `seg`; call it from a tap so the browser allows sound. */
  play: (src: string, starts: number[], seg?: number) => void
  /** Plays the steps of `src` in order, pausing between them; `active` is each step's mark. */
  playSteps: (src: string, steps: Step[]) => void
  pause: () => void
  stop: () => void
  speed: number
  setSpeed: (speed: number) => void
}

export function usePlayer(): Player {
  const audio = useRef<HTMLAudioElement | null>(null)
  const starts = useRef<number[]>([])
  const [src, setSrc] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const [active, setActive] = useState<number | null>(null)
  const [speed, setSpeedState] = useState(savedSpeed)
  const rate = useRef(speed)
  // Reading a question: the steps, the one playing, and the timer for the pause before the next.
  const script = useRef<{ steps: Step[]; i: number } | null>(null)
  const gap = useRef(0)
  const [scripting, setScripting] = useState(false)

  const element = useCallback(() => {
    if (audio.current) return audio.current
    const a = new Audio()
    a.preload = 'auto'
    a.preservesPitch = true
    a.addEventListener('play', () => setPlaying(true))
    a.addEventListener('pause', () => {
      setPlaying(false)
      setLoading(false)
    })
    a.addEventListener('waiting', () => setLoading(true))
    a.addEventListener('playing', () => setLoading(false))
    a.addEventListener('error', () => setLoading(false))
    a.addEventListener('ended', () => {
      setPlaying(false)
      setActive(null)
      script.current = null
      setScripting(false)
    })
    audio.current = a
    return a
  }, [])

  const runStep = useCallback(() => {
    const a = audio.current
    const s = script.current
    const step = s?.steps[s.i]
    if (!a || !s || !step) {
      script.current = null
      setScripting(false)
      setActive(null)
      return
    }
    setActive(step.mark)
    if (Math.abs(a.currentTime - step.from) > 0.04) a.currentTime = step.from
    void a.play().catch(() => {
      script.current = null
      setScripting(false)
    })
  }, [])

  // While playing, follow the time: in a lesson page, mark the segment it falls in; in a question,
  // stop at the end of the step and go on to the next one after its pause.
  useEffect(() => {
    if (!playing) return
    let raf = 0
    const tick = () => {
      const a = audio.current
      const t = a?.currentTime ?? 0
      const s = script.current
      if (s) {
        const step = s.steps[s.i]
        if (a && step && t >= step.to - 0.02) {
          a.pause()
          s.i++
          gap.current = window.setTimeout(runStep, (step.gap * 1000) / rate.current)
          return
        }
      } else {
        let seg = 0
        for (let i = 0; i < starts.current.length; i++) if (starts.current[i] <= t + 0.05) seg = i
        setActive((x) => (x === seg ? x : seg))
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, runStep])

  // Leaving the page stops the sound.
  useEffect(
    () => () => {
      clearTimeout(gap.current)
      script.current = null
      audio.current?.pause()
      audio.current?.removeAttribute('src')
    },
    [],
  )

  /** Points the element at `url` (from `at` seconds) and sets the speed; a new source resets the rate. */
  const load = useCallback(
    (url: string, at: number) => {
      const a = element()
      playingUrl = url
      if (a.dataset.url === url && a.readyState >= 1) a.currentTime = at
      else {
        a.dataset.url = url
        const local = ready.get(url)
        if (local) {
          // Already downloaded: starts at once; jump to `at` as soon as it's open.
          a.src = local
          if (at > 0) a.addEventListener('loadedmetadata', () => (a.currentTime = at), { once: true })
        } else a.src = `${url}#t=${at}` // a media fragment starts there even before the file has loaded
        preload(url)
      }
      a.defaultPlaybackRate = a.playbackRate = rate.current
      setSrc(url)
      // Until the 'playing' event, the voice hasn't started: show loading, highlight nothing.
      setLoading(a.paused || a.readyState < 3)
      return a
    },
    [element],
  )

  const play = useCallback(
    (url: string, segStarts: number[], seg = 0) => {
      clearTimeout(gap.current)
      script.current = null
      setScripting(false)
      starts.current = segStarts
      const a = load(url, segStarts[seg] ?? 0)
      setActive(seg)
      void a.play().catch(() => setPlaying(false))
    },
    [load],
  )

  const playSteps = useCallback(
    (url: string, steps: Step[]) => {
      clearTimeout(gap.current)
      if (!steps.length) return
      script.current = { steps, i: 0 }
      setScripting(true)
      load(url, steps[0].from)
      runStep()
    },
    [load, runStep],
  )

  const setSpeed = useCallback((value: number) => {
    const v = clampSpeed(value)
    rate.current = v
    setSpeedState(v)
    if (audio.current) audio.current.defaultPlaybackRate = audio.current.playbackRate = v
    try {
      localStorage.setItem(SPEED_KEY, String(v))
    } catch {
      // storage blocked
    }
  }, [])

  const pause = useCallback(() => {
    clearTimeout(gap.current)
    script.current = null
    setScripting(false)
    audio.current?.pause()
  }, [])
  const stop = useCallback(() => {
    pause()
    setActive(null)
  }, [pause])

  return { src, playing: playing || scripting, loading, active: loading ? null : active, play, playSteps, pause, stop, speed, setSpeed }
}
