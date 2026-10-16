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
  /** Missed questions you got right on the second try (shown as a win on the results screen). */
  fixed?: string[]
  /** Questions skipped in the first pass: not asked again, and left out of the score. */
  skipped?: string[]
  startedAt: string
  updatedAt: string
  finishedAt?: string
}

export type HistoryEntry = { at: string; points: number; total: number }

/** Where you are in an exam's lesson. `doneAt` is set once you reach the last page. */
export type LessonProgress = { page: number; doneAt?: string }

const key = (kind: 'session' | 'history' | 'lesson', subject: string, exam: string) => `exams:v1:${kind}:${subject}/${exam}`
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

export const loadLesson = (subject: string, exam: string) => read<LessonProgress>(key('lesson', subject, exam))

export function saveLesson(subject: string, exam: string, progress: LessonProgress) {
  write(key('lesson', subject, exam), progress)
  write(LAST, `${subject}/${exam}`)
}

/** What you did on one day (local date): answers given, how many were right, lessons finished. */
export type Day = { answers: number; correct: number; lessons: number }
const DAYS = 'exams:v1:days'
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function recordActivity(kind: 'answer' | 'lesson', correct = false) {
  const days = read<Record<string, Day>>(DAYS) ?? {}
  const key = dayKey()
  const day = days[key] ?? { answers: 0, correct: 0, lessons: 0 }
  if (kind === 'answer') {
    day.answers++
    if (correct) day.correct++
  } else day.lessons++
  days[key] = day
  // Keep about two months: enough for any streak worth showing.
  write(DAYS, Object.fromEntries(Object.entries(days).sort(([a], [b]) => b.localeCompare(a)).slice(0, 60)))
}

export type WeekDay = { label: string; state: 'studied' | 'rest' | 'missed' | 'today' | 'future' }

/**
 * Today's numbers, the streak and this week (Monday first: every week is a fresh start).
 * The streak is forgiving: one missed day in any seven is a rest day and doesn't break it, and today
 * doesn't count against you until it's over.
 */
export function studyStats(): { today: Day; streak: number; week: WeekDay[] } {
  const days = read<Record<string, Day>>(DAYS) ?? {}
  const now = new Date()
  const today = days[dayKey(now)] ?? { answers: 0, correct: 0, lessons: 0 }

  const rest = new Set<string>()
  let streak = 0
  let lastRest = -Infinity
  const d = new Date(now)
  if (!days[dayKey(d)]) d.setDate(d.getDate() - 1)
  for (let back = 0; back < 60; back++) {
    if (days[dayKey(d)]) streak++
    else {
      const before = new Date(d)
      before.setDate(before.getDate() - 1)
      // A rest day bridges two study days, at most once a week.
      if (streak > 0 && back - lastRest >= 7 && days[dayKey(before)]) {
        rest.add(dayKey(d))
        lastRest = back
      } else break
    }
    d.setDate(d.getDate() - 1)
  }

  const monday = new Date(now)
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7))
  const week = Array.from({ length: 7 }, (_, i): WeekDay => {
    const day = new Date(monday)
    day.setDate(monday.getDate() + i)
    const key = dayKey(day)
    const label = 'MTWTFSS'[i]
    if (days[key]) return { label, state: 'studied' }
    if (key === dayKey(now)) return { label, state: 'today' }
    if (day > now) return { label, state: 'future' }
    return { label, state: rest.has(key) ? 'rest' : 'missed' }
  })
  return { today, streak, week }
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
    skipped: session.skipped?.filter((id) => byId.has(id)),
    index: Math.min(session.index, list.length - 1),
    current: session.index < list.length ? session.current : null,
  }
}

export const sessionPoints = (s: Session) => Object.values(s.results).reduce((sum, a) => sum + a.points, 0)

/** Runs of right answers in the main phase (answers are a prefix of `order`): the current run and the best one. */
export function streakOf(s: Session): { current: number; best: number } {
  let current = 0
  let best = 0
  for (const id of s.order) {
    const r = s.results[id]
    if (!r) break
    current = r.points >= 1 ? current + 1 : 0
    best = Math.max(best, current)
  }
  return { current, best }
}

export type ExamStatus =
  | { state: 'new' }
  | { state: 'progress'; answered: number; total: number }
  | { state: 'done'; best: number; last: number; attempts: number }

/** For exam lists: in progress, best score, or not taken. */
export function examStatus(subject: string, exam: string, questionCount: number): ExamStatus {
  const session = loadSession(subject, exam)
  if (session && !session.finishedAt && (Object.keys(session.results).length || session.current || session.skipped?.length))
    return { state: 'progress', answered: Object.keys(session.results).length + (session.skipped?.length ?? 0), total: questionCount }
  const history = loadHistory(subject, exam)
  if (!history.length) return { state: 'new' }
  const pct = (h: HistoryEntry) => (h.total ? Math.round((h.points / h.total) * 100) : 0)
  return { state: 'done', best: Math.max(...history.map(pct)), last: pct(history[history.length - 1]), attempts: history.length }
}
