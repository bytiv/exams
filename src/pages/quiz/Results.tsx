import { useEffect, useRef, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ArrowRight, BookOpen, Flame, RotateCcw, SkipForward, Timer, Trophy, Wrench } from 'lucide-react'
import { Badge, Button, Card, ProgressBar, Ring, buttonClass, useCountUp } from '../../components/ui.tsx'
import { confetti } from '../../lib/confetti.ts'
import { useCatalog } from '../../lib/data.tsx'
import { cheer } from '../../lib/feedback.ts'
import { accentOf, formatDate, formatPoints, percent } from '../../lib/format.ts'
import { loadHistory, sessionPoints, streakOf, type Response, type Session } from '../../lib/progress.ts'
import type { Exam, Question } from '../../lib/schema.ts'

type Props = { exam: Exam; session: Session; subject: string; examId: string; onRestart: () => void }

const BANDS: { min: number; title: string; line: string }[] = [
  { min: 90, title: 'Outstanding!', line: 'You know this material inside out.' },
  { min: 70, title: 'Great work!', line: 'Strong result. Review the few you missed and it’s yours.' },
  { min: 50, title: 'Good effort', line: 'You’re getting there. Go over the misses below.' },
  { min: 0, title: 'A good start', line: 'Every miss now is one you won’t make on exam day. Reread the lesson and try again tomorrow.' },
]

export default function Results({ exam, session, subject, examId, onRestart }: Props) {
  const { catalog } = useCatalog()
  const subj = catalog?.subjects.find((s) => s.slug === subject)
  const byId = new Map(exam.questions.map((q) => [q.id, q]))
  // Skipped questions are left out of the score, the categories and the mistakes.
  const skipped = new Set(session.skipped ?? [])
  const total = session.order.length - skipped.size
  const points = sessionPoints(session)
  const pct = percent(points, total)
  const shown = useCountUp(pct)
  const band = BANDS.find((b) => pct >= b.min)!
  const color = pct >= 70 ? 'var(--good)' : pct >= 50 ? 'var(--warn)' : 'var(--accent)'
  const fixed = session.fixed?.length ?? 0
  const best = streakOf(session).best
  const history = loadHistory(subject, examId)
  const earlier = history.slice(0, -1)
  const newBest = earlier.length > 0 && pct > Math.max(...earlier.map((h) => percent(h.points, h.total)))
  const minutes = session.finishedAt ? (Date.parse(session.finishedAt) - Date.parse(session.startedAt)) / 60000 : 0

  // Celebrate only right after finishing, not every time you look at old results.
  const celebrated = useRef(false)
  useEffect(() => {
    if (celebrated.current || !session.finishedAt || Date.now() - Date.parse(session.finishedAt) > 15000) return
    celebrated.current = true
    cheer('complete')
    // Confetti is kept special: only for strong results.
    if (pct >= 80) {
      const colors = [accentOf(subj?.color), '#fbbf24', '#34d399', '#f472b6', '#60a5fa']
      confetti({ colors, count: pct >= 90 ? 150 : 80 })
      if (pct >= 90) setTimeout(() => confetti({ colors, count: 70, x: 0.2, y: 0.5 }), 350)
    }
  }, [session.finishedAt, pct, subj?.color])

  const categories = new Map<string, { points: number; total: number }>()
  for (const id of session.order) {
    if (skipped.has(id)) continue
    const q = byId.get(id)
    if (!q) continue
    const name = q.category || 'General'
    const c = categories.get(name) ?? { points: 0, total: 0 }
    c.points += session.results[id]?.points ?? 0
    c.total += 1
    categories.set(name, c)
  }

  const mistakes = session.order
    .filter((id) => !skipped.has(id))
    .map((id) => byId.get(id))
    .filter((q): q is Question => !!q && (session.results[q.id]?.points ?? 0) < 1)
  const recent = history.slice(-6).reverse()
  const lesson = exam.lesson
  const nextPart =
    lesson?.part && lesson.parts && lesson.part < lesson.parts && exam.request
      ? subj?.exams.find((e) => e.request === exam.request && e.lesson?.part === lesson.part! + 1)
      : undefined

  return (
    <div className="space-y-4">
      <Card className="animate-rise overflow-hidden">
        <div className="bg-[radial-gradient(120%_90%_at_50%_0%,var(--accent-soft),transparent_70%)] px-6 pb-7 pt-9 text-center sm:px-10">
          <Ring value={pct} size={164} stroke={14} color={color} className="mx-auto">
            <div>
              <div className="text-4xl font-bold tabular-nums" style={{ color }}>
                {Math.round(shown)}%
              </div>
              <div className="text-sm font-medium text-muted tabular-nums">
                {formatPoints(points)} / {total}
              </div>
            </div>
          </Ring>
          <h1 className="mt-5 animate-pop text-[1.75rem] font-bold tracking-tight [animation-delay:250ms]">{band.title}</h1>
          <p className="mx-auto mt-1.5 max-w-sm text-muted">{band.line}</p>
          {/* Open with a win: what you improved, not only what you missed. */}
          {(newBest || fixed > 0 || skipped.size > 0) && (
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              {newBest && (
                <Badge tone="gold" className="animate-pop px-3 py-1 text-sm [animation-delay:450ms]">
                  <Trophy className="size-4" /> New personal best
                </Badge>
              )}
              {fixed > 0 && (
                <Badge tone="good" className="animate-pop px-3 py-1 text-sm [animation-delay:550ms]">
                  <Wrench className="size-4" /> {fixed} fixed on the second try
                </Badge>
              )}
              {skipped.size > 0 && (
                <Badge className="animate-pop px-3 py-1 text-sm [animation-delay:650ms]">
                  <SkipForward className="size-4" /> {skipped.size} skipped
                </Badge>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 border-t border-line">
          <Stat label="Right" value={`${Object.values(session.results).filter((a) => a.points >= 1).length}/${total}`} />
          <Stat
            label="Best streak"
            value={
              <span className="flex items-center justify-center gap-1">
                <Flame className="size-5 fill-flame/25 text-flame" /> {best}
              </span>
            }
          />
          <Stat
            label="Time"
            value={
              minutes > 0 && minutes < 180 ? (
                <span className="flex items-center justify-center gap-1">
                  <Timer className="size-5 text-muted" /> {Math.max(1, Math.round(minutes))}m
                </span>
              ) : (
                '—'
              )
            }
          />
        </div>

        <div className="flex flex-col gap-2.5 border-t border-line p-5 sm:flex-row sm:justify-center">
          <Button variant="primary" size="lg" onClick={onRestart}>
            <RotateCcw className="size-5" /> Try again
          </Button>
          {lesson && (
            <Link to={`/s/${subject}/${examId}/lesson`} className={buttonClass('secondary', 'lg')}>
              <BookOpen className="size-5" /> Review the lesson
            </Link>
          )}
          <Link to={`/s/${subject}`} className={buttonClass('ghost', 'lg')}>
            Back to exams
          </Link>
        </div>
      </Card>

      {nextPart && (
        <Link
          to={`/s/${subject}/${nextPart.id}`}
          className="group flex animate-rise items-center gap-4 rounded-3xl border border-accent/30 bg-accent-soft p-5 transition hover:-translate-y-0.5 hover:shadow-lift [animation-delay:120ms]"
        >
          <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-surface text-2xl shadow-soft">{nextPart.icon ?? '📖'}</div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-accent-ink">
              Up next · Part {lesson!.part! + 1} of {lesson!.parts}
            </div>
            <div dir="auto" className="truncate text-left font-semibold">
              {nextPart.title}
            </div>
          </div>
          <ArrowRight className="size-5 shrink-0 text-accent-ink transition group-hover:translate-x-1" />
        </Link>
      )}

      {categories.size > 1 && (
        <Card className="animate-rise space-y-4 p-5 [animation-delay:160ms] sm:p-6">
          <h2 className="font-semibold">By topic</h2>
          {[...categories].map(([name, c], i) => {
            const p = percent(c.points, c.total)
            return (
              <div key={name} className="animate-rise space-y-1.5" style={{ animationDelay: `${200 + i * 60}ms` }}>
                <div className="flex justify-between gap-3 text-sm">
                  <span dir="auto" className="font-medium">
                    {name}
                  </span>
                  <span className="tabular-nums text-muted">
                    {formatPoints(c.points)}/{c.total}
                  </span>
                </div>
                <ProgressBar value={p} tone={p >= 70 ? 'good' : p >= 50 ? 'warn' : 'accent'} />
              </div>
            )
          })}
        </Card>
      )}

      <Card className="animate-rise space-y-3 p-5 [animation-delay:200ms] sm:p-6">
        <h2 className="font-semibold">
          {mistakes.length ? 'Worth another look' : 'Questions to review'}{' '}
          {mistakes.length > 0 && <span className="text-muted">({mistakes.length})</span>}
        </h2>
        {mistakes.length === 0 && <p className="text-sm text-muted">No mistakes. Every single one right. 🎯</p>}
        {mistakes.map((q) => (
          <div key={q.id} dir="auto" className="space-y-2 rounded-2xl bg-sunken/70 p-4">
            <p className="whitespace-pre-line font-medium leading-relaxed">{q.question}</p>
            <p className="text-sm">
              <span className="text-muted">You: </span>
              <span className="text-bad">{describeResponse(q, session.results[q.id]?.response)}</span>
            </p>
            <p className="text-sm">
              <span className="text-muted">Answer: </span>
              <span className="font-medium text-good">{describeCorrect(q)}</span>
            </p>
            {q.topic && <p className="text-xs font-medium text-accent-ink">Review: {q.topic}</p>}
          </div>
        ))}
      </Card>

      {recent.length > 1 && (
        <Card className="animate-rise space-y-2 p-5 [animation-delay:240ms] sm:p-6">
          <h2 className="font-semibold">Previous attempts</h2>
          {recent.map((h) => (
            <div key={h.at} className="flex justify-between text-sm">
              <span className="text-muted">{formatDate(h.at)}</span>
              <span className="tabular-nums">
                {formatPoints(h.points)}/{h.total} · {percent(h.points, h.total)}%
              </span>
            </div>
          ))}
        </Card>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="border-e border-line px-2 py-4 text-center last:border-e-0">
      <div className="text-xl font-bold tabular-nums">{value}</div>
      <div className="mt-0.5 text-xs font-medium text-muted">{label}</div>
    </div>
  )
}

function describeCorrect(q: Question) {
  switch (q.type) {
    case 'mcq':
      return q.options[q.correctAnswer]
    case 'tf':
      return q.answer ? 'True' : 'False'
    case 'fill':
      return q.answers.map((a) => (Array.isArray(a) ? a[0] : a)).join(' · ')
    case 'written':
      return q.modelAnswer.length > 220 ? `${q.modelAnswer.slice(0, 220)}…` : q.modelAnswer
  }
}

function describeResponse(q: Question, r: Response | undefined) {
  if (!r) return '—'
  if (r.type === 'mcq' && q.type === 'mcq') return q.options[r.choice] ?? '—'
  if (r.type === 'tf') return r.value ? 'True' : 'False'
  if (r.type === 'fill') return r.values.map((v) => v.trim() || '—').join(' · ')
  if (r.type === 'written') return r.text.trim() || '—'
  return '—'
}
