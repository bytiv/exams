// Exam progress lives in localStorage (per browser), saved after every answer so any exam can be resumed.
import type { Exam } from './schema.ts'

export type Response =
  | { type: 'mcq'; choice: number } // index in the exam file's options (not the shuffled position)
  | { type: 'tf'; value: boolean }
  | { type: 'fill'; values: string[]; override?: boolean }
  | { type: 'written'; text: string }

/** points: 1 correct, 0.5 partly, 0 wrong (fill questions can be in between). */
export type Attempt = { points: number; response: Response }

export type Session = {
  v: 1
  /** Question ids in the (shuffled) order they are asked. */
  order: string[]
  /** For each MCQ: the original option index shown at each position. */
  optionOrder: Record<string, number[]>
  phase: 'main' | 'review'
  index: number
  /** Questions answered wrong in the main phase, asked again at the end (doesn't change the score). */
  review: string[]
  /** First attempt at each question: this is what's scored. */
  results: Record<string, Attempt>
  /** The answer to the question on screen, until you move on. */
  current: Attempt | null
  /** Questions asked in random order (false = the exam file's order). Missing in older saves = true. */
  shuffled?: boolean
  startedAt: string
  updatedAt: string
  finishedAt?: string
}

export type HistoryEntry = { at: string; points: number; total: number }

const key = (kind: 'session' | 'history', subject: string, exam: string) => `exams:v1:${kind}:${subject}/${exam}`
const LAST = 'exams:v1:last'
const SHUFFLE = 'exams:v1:shuffle'

function read<T>(k: string): T | null {
  try {
    const v = localStorage.getItem(k)
    return v ? (JSON.parse(v) as T) : null
  } catch {
    return null
  }
}

function write(k: string, value: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(value))
  } catch {
    // storage blocked or full: progress just won't persist
  }
}

export const loadSession = (subject: string, exam: string) => read<Session>(key('session', subject, exam))

export function saveSession(subject: string, exam: string, session: Session) {
  write(key('session', subject, exam), { ...session, updatedAt: new Date().toISOString() })
  write(LAST, `${subject}/${exam}`)
}

export function clearSession(subject: string, exam: string) {
  try {
    localStorage.removeItem(key('session', subject, exam))
  } catch {
    // ignore
  }
}

export const loadHistory = (subject: string, exam: string) => read<HistoryEntry[]>(key('history', subject, exam)) ?? []

export function addHistory(subject: string, exam: string, entry: HistoryEntry) {
  write(key('history', subject, exam), [...loadHistory(subject, exam), entry].slice(-20))
}

export function lastActive(): { subject: string; exam: string } | null {
  const v = read<string>(LAST)
  const i = v?.indexOf('/') ?? -1
  return v && i > 0 ? { subject: v.slice(0, i), exam: v.slice(i + 1) } : null
}

export function shuffle<T>(items: T[]): T[] {
  const a = items.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Whether new attempts shuffle the question order (options are always shuffled). Remembered per browser. */
export const getShufflePref = () => read<boolean>(SHUFFLE) ?? true
export const setShufflePref = (on: boolean) => write(SHUFFLE, on)

export function newSession(exam: Exam, shuffleQuestions = getShufflePref()): Session {
  const now = new Date().toISOString()
  const optionOrder: Record<string, number[]> = {}
  for (const q of exam.questions) if (q.type === 'mcq') optionOrder[q.id] = shuffle(q.options.map((_, i) => i))
  const ids = exam.questions.map((q) => q.id)
  return {
    v: 1,
    order: shuffleQuestions ? shuffle(ids) : ids,
    shuffled: shuffleQuestions,
    optionOrder,
    phase: 'main',
    index: 0,
    review: [],
    results: {},
    current: null,
    startedAt: now,
    updatedAt: now,
  }
}

/** Keeps a saved session usable after the exam file was edited (removed questions/changed options). */
export function reconcile(session: Session, exam: Exam): Session {
  const byId = new Map(exam.questions.map((q) => [q.id, q]))
  const optionOrder = { ...session.optionOrder }
  for (const q of exam.questions)
    if (q.type === 'mcq' && optionOrder[q.id]?.length !== q.options.length)
      optionOrder[q.id] = shuffle(q.options.map((_, i) => i))
  const order = session.order.filter((id) => byId.has(id))
  const review = session.review.filter((id) => byId.has(id))
  const list = session.phase === 'main' ? order : review
  if (!list.length) return newSession(exam, session.shuffled ?? true)
  return {
    ...session,
    order,
    review,
    optionOrder,
    results: Object.fromEntries(Object.entries(session.results).filter(([id]) => byId.has(id))),
    index: Math.min(session.index, list.length - 1),
    current: session.index < list.length ? session.current : null,
  }
}

export const sessionPoints = (s: Session) => Object.values(s.results).reduce((sum, a) => sum + a.points, 0)

export type ExamStatus =
  | { state: 'new' }
  | { state: 'progress'; answered: number; total: number }
  | { state: 'done'; best: number; last: number; attempts: number }

/** For exam lists: in progress, best score, or not taken. */
export function examStatus(subject: string, exam: string, questionCount: number): ExamStatus {
  const session = loadSession(subject, exam)
  if (session && !session.finishedAt && (Object.keys(session.results).length || session.current))
    return { state: 'progress', answered: Object.keys(session.results).length, total: questionCount }
  const history = loadHistory(subject, exam)
  if (!history.length) return { state: 'new' }
  const pct = (h: HistoryEntry) => (h.total ? Math.round((h.points / h.total) * 100) : 0)
  return { state: 'done', best: Math.max(...history.map(pct)), last: pct(history[history.length - 1]), attempts: history.length }
}
