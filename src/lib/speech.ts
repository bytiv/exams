// What the voice reads for a question or a quick check, and how the player reads it back in screen order.
// Voices clip lone words, so each option is spoken together with its label as one short sentence
// ("Option A: The Renaissance." / «الْخِيَارُ أَلِفْ: يَا.»). Options are shuffled on screen, so the recording
// holds the question and then every option with every label (position × option); the player picks, for each
// position, the option shown there, with a pause between options.
import { BLANK } from './checks.ts'
import { sentence, speech, type Segment } from './markdown.ts'
import type { AudioClip, Lang, LessonCheck, Question } from './schema.ts'

/** The keys shown on multiple-choice options. */
export const OPTION_KEYS: Record<Lang, string[]> = {
  en: ['A', 'B', 'C', 'D', 'E', 'F'],
  ar: ['أ', 'ب', 'ج', 'د', 'هـ', 'و'],
}

const WORDS: Record<Lang, { labels: string[]; tf: string; blank: string }> = {
  en: { labels: OPTION_KEYS.en.map((k) => `Option ${k}`), tf: 'True or false?', blank: 'blank' },
  ar: { labels: ['أَلِفْ', 'بَاءْ', 'جِيمْ', 'دَالْ', 'هَاءْ', 'وَاوْ'].map((l) => `الْخِيَارُ ${l}`), tf: 'صَوَابٌ أَمْ خَطَأٌ؟', blank: 'فَرَاغٌ' },
}

/** Segments of a question's recording (see above). Arabic uses the fully vowelled `spoken` copy when there is one. */
export function questionSpeech(q: Question | LessonCheck, lang: Lang): Segment[] {
  const w = WORDS[lang]
  const say = (s: string) => sentence(speech(s.replace(BLANK, ` ${w.blank} `)))
  const segments: Segment[] = [{ text: say(q.spoken?.question ?? q.question), pause: 0.3 }]
  if (q.type === 'mcq') {
    const options = q.spoken?.options?.length === q.options.length ? q.spoken.options : q.options
    for (const label of w.labels.slice(0, options.length)) for (const o of options) segments.push({ text: say(`${label}: ${o}`), pause: 0.3 })
  }
  if (q.type === 'tf') segments.push({ text: w.tf, pause: 0.3 })
  return segments
}

/** A stretch of a recording to play, what to highlight meanwhile (0 = the question, n = option n-1), and the pause after it. */
export type Step = { from: number; to: number; mark: number; gap: number }

/** The reading order for what's on screen: the question, then "Option A: <the option shown first>.", and so on. */
export function questionSteps(q: Question | LessonCheck, clip: AudioClip, order?: number[]): Step[] {
  const part = (i: number) => ({ from: clip.starts[i], to: clip.ends?.[i] ?? (clip.starts[i + 1] ?? clip.duration) - 0.25 })
  const steps: Step[] = [{ ...part(0), mark: 0, gap: 0.6 }]
  if (q.type === 'mcq') {
    const n = q.options.length
    ;(order ?? q.options.map((_, i) => i)).forEach((original, pos) => steps.push({ ...part(1 + pos * n + original), mark: original + 1, gap: 0.6 }))
  }
  if (q.type === 'tf') steps.push({ ...part(1), mark: 0, gap: 0 })
  return steps
}
