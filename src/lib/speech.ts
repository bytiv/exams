// What the voice reads for a question or a quick check, and how the player reads it back in screen order.
// Voices clip lone words, so each option is spoken together with its label as one short sentence
// ("Option A: The Renaissance." / «الْخِيَارُ أَلِفْ: يَا.»). Options are shuffled on screen, so the recording
// holds the question and then every option with every label (position × option); the player picks, for each
// position, the option shown there, with a pause between options. The end of the recording is what's read after
// answering, sentence by sentence: the explanation (and a written question's model answer and key points).
import { BLANK } from './checks.ts'
import { sentence, sentences, speech, type Segment } from './markdown.ts'
import type { AudioClip, Lang, LessonCheck, Question } from './schema.ts'

/** The keys shown on multiple-choice options. */
export const OPTION_KEYS: Record<Lang, string[]> = {
  en: ['A', 'B', 'C', 'D', 'E', 'F'],
  ar: ['أ', 'ب', 'ج', 'د', 'هـ', 'و'],
  fr: ['A', 'B', 'C', 'D', 'E', 'F'],
}

const WORDS: Record<Lang, { labels: string[]; tf: string; blank: string; truth: [string, string] }> = {
  en: { labels: OPTION_KEYS.en.map((k) => `Option ${k}`), tf: 'True or false?', blank: 'blank', truth: ['The statement is false.', 'The statement is true.'] },
  ar: {
    labels: ['أَلِفْ', 'بَاءْ', 'جِيمْ', 'دَالْ', 'هَاءْ', 'وَاوْ'].map((l) => `الْخِيَارُ ${l}`),
    tf: 'صَوَابٌ أَمْ خَطَأٌ؟',
    blank: 'فَرَاغٌ',
    truth: ['الْعِبَارَةُ خَاطِئَةٌ.', 'الْعِبَارَةُ صَحِيحَةٌ.'],
  },
  fr: { labels: OPTION_KEYS.fr.map((k) => `Réponse ${k}`), tf: 'Vrai ou faux ?', blank: 'blanc', truth: ["L'affirmation est fausse.", "L'affirmation est vraie."] },
}

/**
 * Marks for what's read after answering, one per sentence, so the screen can highlight it and jump to it: sentence n
 * of the explanation is EXPLANATION + n (true/false starts with "The statement is true.", so its explanation is
 * EXPLANATION + 1 on), of a written question's model answer MODEL_ANSWER + n, and of key point i keyPointMark(i) + n.
 */
export const EXPLANATION = 1000
export const MODEL_ANSWER = 2000
const KEY_POINT = 3000
export const keyPointMark = (i: number) => KEY_POINT + 100 * i

/** A sentence of the explanation. */
export const isExplanationMark = (mark: number | null | undefined) => mark != null && mark >= EXPLANATION && mark < MODEL_ANSWER
/** A sentence of the model answer or its key points: what the answer's ▶ reads. */
export const isAnswerMark = (mark: number | null | undefined) => mark != null && mark >= MODEL_ANSWER

/** How many segments come before the part that's read after answering. */
const askedCount = (q: Question | LessonCheck) => (q.type === 'mcq' ? 1 + q.options.length ** 2 : q.type === 'tf' ? 2 : 1)

/** Read after answering: a written question's model answer and key points, then the explanation (true/false first says which it is). */
function afterSpeech(q: Question | LessonCheck, lang: Lang): (Segment & { mark: number })[] {
  const w = WORDS[lang]
  const out: (Segment & { mark: number })[] = []
  const add = (text: string, mark: number) => sentences(text).forEach((s, n) => out.push({ text: sentence(speech(s.text)), pause: 0.35, mark: mark + n }))
  if (q.type === 'written') {
    add(q.spoken?.modelAnswer ?? q.modelAnswer, MODEL_ANSWER)
    const points = q.spoken?.keyPoints?.length === q.keyPoints?.length ? q.spoken?.keyPoints : q.keyPoints
    points?.forEach((p, i) => add(p, keyPointMark(i)))
  }
  const why = q.spoken?.explanation ?? q.explanation
  if (q.type === 'tf') add(`${w.truth[Number(q.answer)]} ${why ?? ''}`, EXPLANATION)
  else if (why) add(why, EXPLANATION)
  return out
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
  return [...segments, ...afterSpeech(q, lang).map(({ text, pause }) => ({ text, pause }))]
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

/** What's read after answering, if the recording has it. */
export function explanationSteps(q: Question | LessonCheck, clip: AudioClip, lang: Lang): Step[] {
  const first = askedCount(q)
  const marks = afterSpeech(q, lang).map((s) => s.mark)
  if (clip.starts.length !== first + marks.length) return []
  const part = (i: number) => ({ from: clip.starts[i], to: clip.ends?.[i] ?? (clip.starts[i + 1] ?? clip.duration) - 0.25 })
  return marks.map((mark, i) => ({ ...part(first + i), mark, gap: 0.35 }))
}

/** The steps from the one that reads `mark` on (a tapped sentence); all of them when `mark` isn't given or isn't there. */
export function stepsFrom(steps: Step[], mark?: number): Step[] {
  const i = mark == null ? -1 : steps.findIndex((s) => s.mark === mark)
  return i > 0 ? steps.slice(i) : steps
}
