import { Link } from 'react-router'
import { RotateCcw } from 'lucide-react'
import { Button, Card, ProgressBar } from '../../components/ui.tsx'
import { formatDate, formatPoints, percent } from '../../lib/format.ts'
import { loadHistory, sessionPoints, type Response, type Session } from '../../lib/progress.ts'
import type { Exam, Question } from '../../lib/schema.ts'

type Props = { exam: Exam; session: Session; subject: string; examId: string; onRestart: () => void }

const MESSAGES: [number, string][] = [
  [90, 'Excellent — you know this material.'],
  [75, 'Very good. Review the few you missed.'],
  [60, 'Good. Focus on the topics below.'],
  [0, 'Needs more review — go over the explanations and try again.'],
]

export default function Results({ exam, session, subject, examId, onRestart }: Props) {
  const byId = new Map(exam.questions.map((q) => [q.id, q]))
  const total = session.order.length
  const points = sessionPoints(session)
  const pct = percent(points, total)
  const tone = pct >= 80 ? 'text-good' : pct >= 60 ? 'text-warn' : 'text-bad'

  const categories = new Map<string, { points: number; total: number }>()
  for (const id of session.order) {
    const q = byId.get(id)
    if (!q) continue
    const name = q.category || 'General'
    const c = categories.get(name) ?? { points: 0, total: 0 }
    c.points += session.results[id]?.points ?? 0
    c.total += 1
    categories.set(name, c)
  }

  const mistakes = session.order
    .map((id) => byId.get(id))
    .filter((q): q is Question => !!q && (session.results[q.id]?.points ?? 0) < 1)
  const history = loadHistory(subject, examId).slice(-6).reverse()

  return (
    <div className="space-y-5">
      <Card className="p-6 text-center sm:p-8">
        <ScoreRing value={pct} className={tone} />
        <h1 className="mt-4 text-xl font-bold">Exam complete</h1>
        <p dir="auto" className="mt-1 text-sm text-muted">
          {exam.title}
        </p>
        <p className="mt-3 text-3xl font-bold">
          {formatPoints(points)} / {total}
        </p>
        <p className="mt-2 text-muted">{MESSAGES.find(([min]) => pct >= min)?.[1]}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button variant="primary" onClick={onRestart}>
            <RotateCcw className="size-4" /> Try again
          </Button>
          <Link
            to={`/s/${subject}`}
            className="inline-flex h-10 items-center rounded-xl border border-line bg-surface px-4 text-sm font-medium hover:bg-sunken"
          >
            Back to exams
          </Link>
        </div>
      </Card>

      {categories.size > 1 && (
        <Card className="space-y-3 p-5">
          <h2 className="font-semibold">By topic</h2>
          {[...categories].map(([name, c]) => (
            <div key={name} className="space-y-1">
              <div className="flex justify-between gap-3 text-sm">
                <span dir="auto">{name}</span>
                <span className="text-muted">
                  {formatPoints(c.points)}/{c.total}
                </span>
              </div>
              <ProgressBar value={percent(c.points, c.total)} />
            </div>
          ))}
        </Card>
      )}

      <Card className="space-y-3 p-5">
        <h2 className="font-semibold">
          Questions to review {mistakes.length > 0 && <span className="text-muted">({mistakes.length})</span>}
        </h2>
        {mistakes.length === 0 && <p className="text-sm text-muted">No mistakes. Nice.</p>}
        {mistakes.map((q) => (
          <div key={q.id} dir="auto" className="space-y-1.5 rounded-xl border border-line p-4">
            <p className="whitespace-pre-line font-medium leading-relaxed">{q.question}</p>
            <p className="text-sm">
              <span className="text-muted">Your answer: </span>
              <span className="text-bad">{describeResponse(q, session.results[q.id]?.response)}</span>
            </p>
            <p className="text-sm">
              <span className="text-muted">Correct: </span>
              <span className="text-good">{describeCorrect(q)}</span>
            </p>
            {q.topic && <p className="text-xs text-muted">Review: {q.topic}</p>}
          </div>
        ))}
      </Card>

      {history.length > 1 && (
        <Card className="space-y-2 p-5">
          <h2 className="font-semibold">Previous attempts</h2>
          {history.map((h) => (
            <div key={h.at} className="flex justify-between text-sm">
              <span className="text-muted">{formatDate(h.at)}</span>
              <span>
                {formatPoints(h.points)}/{h.total} · {percent(h.points, h.total)}%
              </span>
            </div>
          ))}
        </Card>
      )}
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

function ScoreRing({ value, className }: { value: number; className?: string }) {
  const r = 52
  const c = 2 * Math.PI * r
  return (
    <div className="relative mx-auto size-36">
      <svg viewBox="0 0 120 120" className="size-full -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" className="stroke-sunken" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value / 100)}
          className={`stroke-current transition-all duration-700 ${className ?? ''}`}
        />
      </svg>
      <div className={`absolute inset-0 grid place-items-center text-3xl font-bold ${className ?? ''}`}>{value}%</div>
    </div>
  )
}
