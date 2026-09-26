import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowLeft, Flag, ListOrdered, RotateCcw, Shuffle } from 'lucide-react'
import { useUi } from '../components/overlays.tsx'
import { Button, Empty, ProgressBar, Spinner, cx } from '../components/ui.tsx'
import { api, isLocal } from '../lib/api.ts'
import { fetchExam, useCatalog } from '../lib/data.tsx'
import { accentOf, formatPoints } from '../lib/format.ts'
import {
  addHistory,
  clearSession,
  loadSession,
  newSession,
  reconcile,
  saveSession,
  sessionPoints,
  setShufflePref,
  type Attempt,
  type Session,
} from '../lib/progress.ts'
import type { Exam } from '../lib/schema.ts'
import QuestionCard from './quiz/QuestionCard.tsx'
import Results from './quiz/Results.tsx'

export default function QuizPage() {
  const { subject: slug = '', exam: examId = '' } = useParams()
  const { catalog } = useCatalog()
  const { confirm, prompt, toast } = useUi()
  const [exam, setExam] = useState<Exam | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [error, setError] = useState<string | null>(null)
  const subject = catalog?.subjects.find((s) => s.slug === slug)

  useEffect(() => {
    let alive = true
    setExam(null)
    setSession(null)
    setError(null)
    fetchExam(slug, examId)
      .then((ex) => {
        if (!alive) return
        const saved = loadSession(slug, examId)
        setExam(ex)
        setSession(saved ? reconcile(saved, ex) : newSession(ex))
      })
      .catch((e: Error) => alive && setError(e.message))
    return () => {
      alive = false
    }
  }, [slug, examId])

  /** Every change is saved, once there's something worth saving. */
  const update = useCallback(
    (next: Session) => {
      setSession(next)
      if (Object.keys(next.results).length || next.current || next.finishedAt) saveSession(slug, examId, next)
    },
    [slug, examId],
  )

  const list = session ? (session.phase === 'main' ? session.order : session.review) : []
  const question = exam && session && !session.finishedAt ? exam.questions.find((q) => q.id === list[session.index]) : undefined

  const next = useCallback(() => {
    if (!session || !exam) return
    if (session.index < list.length - 1) return update({ ...session, index: session.index + 1, current: null })
    if (session.phase === 'main' && session.review.length) return update({ ...session, phase: 'review', index: 0, current: null })
    const finishedAt = new Date().toISOString()
    addHistory(slug, examId, { at: finishedAt, points: sessionPoints(session), total: session.order.length })
    update({ ...session, current: null, finishedAt })
    window.scrollTo({ top: 0 })
  }, [session, exam, list.length, slug, examId, update])

  // Enter moves on once the question is answered.
  useEffect(() => {
    if (!session?.current) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || document.querySelector('dialog[open]') || document.activeElement instanceof HTMLTextAreaElement) return
      e.preventDefault()
      next()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [session?.current, next])

  if (error)
    return (
      <Empty icon="🤷" title="Couldn't open this exam">
        {error}.{' '}
        <Link to={`/s/${slug}`} className="text-accent-ink underline">
          Back to the subject
        </Link>
      </Empty>
    )
  if (!exam || !session) return <Spinner className="mx-auto mt-20 size-6 text-muted" />

  const accent = { '--accent': accentOf(subject?.color) } as CSSProperties

  const restart = async () => {
    if (!session.finishedAt && Object.keys(session.results).length) {
      const ok = await confirm({ title: 'Start over?', message: 'This attempt is discarded and the questions are reshuffled.', confirmLabel: 'Start over' })
      if (!ok) return
    }
    clearSession(slug, examId)
    setSession(newSession(exam))
    window.scrollTo({ top: 0 })
  }

  const shuffled = session.shuffled ?? true
  const toggleShuffle = async () => {
    const next = !shuffled
    if (!session.finishedAt && Object.keys(session.results).length) {
      const ok = await confirm({
        title: next ? 'Shuffle the questions?' : 'Put the questions in order?',
        message: 'This restarts the exam and discards the current attempt.',
        confirmLabel: 'Restart',
      })
      if (!ok) return
    }
    setShufflePref(next)
    clearSession(slug, examId)
    setSession(newSession(exam, next))
    window.scrollTo({ top: 0 })
  }

  if (session.finishedAt)
    return (
      <div className="accent-scope mx-auto max-w-3xl" style={accent}>
        <Results exam={exam} session={session} subject={slug} examId={examId} onRestart={restart} />
      </div>
    )

  if (!question) return <Spinner className="mx-auto mt-20 size-6 text-muted" />

  const answer = (attempt: Attempt) => {
    const main = session.phase === 'main'
    update({
      ...session,
      current: attempt,
      results: main ? { ...session.results, [question.id]: attempt } : session.results,
      review: main && attempt.points < 1 && !session.review.includes(question.id) ? [...session.review, question.id] : session.review,
    })
  }

  const override = () => {
    if (!session.current) return
    const attempt: Attempt = {
      points: 1,
      response: session.current.response.type === 'fill' ? { ...session.current.response, override: true } : session.current.response,
    }
    const main = session.phase === 'main'
    update({
      ...session,
      current: attempt,
      results: main ? { ...session.results, [question.id]: attempt } : session.results,
      review: main ? session.review.filter((id) => id !== question.id) : session.review,
    })
  }

  const flag = async () => {
    const reason = await prompt({
      title: question.flag ? 'Update or clear the flag' : 'What’s wrong with this question?',
      label: 'The next /generate-exams run fixes flagged questions. Leave empty to clear the flag.',
      initial: question.flag?.reason ?? '',
      placeholder: 'e.g. two options are correct / the answer is wrong / unclear wording',
      multiline: true,
    })
    if (reason === null) return
    try {
      await api.flag(slug, examId, question.id, reason)
      const flagValue = reason.trim() ? { reason: reason.trim(), at: new Date().toISOString() } : undefined
      setExam({ ...exam, questions: exam.questions.map((q) => (q.id === question.id ? { ...q, flag: flagValue } : q)) })
      toast(reason.trim() ? 'Flagged — it gets fixed on the next generation run' : 'Flag cleared')
    } catch (e) {
      toast((e as Error).message, { tone: 'error' })
    }
  }

  const total = session.order.length
  const answeredMain = Object.keys(session.results).length
  const reviewing = session.phase === 'review'
  const isLast = session.index === list.length - 1
  const missed = session.review.length
  const nextLabel = !isLast ? 'Next question' : !reviewing && missed ? `Retry ${missed} missed question${missed === 1 ? '' : 's'}` : 'See results'

  return (
    <div className="accent-scope mx-auto max-w-3xl space-y-5" style={accent}>
      <div className="flex items-center gap-3">
        <Link to={`/s/${slug}`} className="rounded-lg p-1.5 text-muted hover:bg-sunken hover:text-ink" aria-label="Back to exams">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 dir="auto" className="min-w-0 flex-1 truncate text-left font-semibold">
          {exam.title}
        </h1>
        <Button
          size="sm"
          variant="ghost"
          onClick={toggleShuffle}
          title={shuffled ? 'Questions are shuffled. Click to take them in order.' : 'Questions are in order. Click to shuffle.'}
        >
          {shuffled ? <Shuffle className="size-4" /> : <ListOrdered className="size-4" />}
          <span className="hidden sm:inline">{shuffled ? 'Shuffled' : 'In order'}</span>
        </Button>
        <Button size="sm" variant="ghost" onClick={restart} title="Start over">
          <RotateCcw className="size-4" />
        </Button>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-sm">
          <span className={cx('font-medium', reviewing && 'text-warn')}>
            {reviewing ? 'Second try' : 'Question'} {session.index + 1} of {list.length}
          </span>
          <span className="text-muted">
            Score: <b className="text-ink">{formatPoints(sessionPoints(session))}</b> / {answeredMain}
          </span>
        </div>
        <ProgressBar value={reviewing ? ((session.index + (session.current ? 1 : 0)) / list.length) * 100 : (answeredMain / total) * 100} />
      </div>

      <div dir={exam.lang === 'ar' ? 'rtl' : 'ltr'} lang={exam.lang} className="rounded-2xl border border-line bg-surface p-5 sm:p-7">
        <QuestionCard
          key={`${session.phase}-${question.id}`}
          question={question}
          attempt={session.current}
          optionOrder={session.optionOrder[question.id]}
          reviewing={reviewing}
          onAnswer={answer}
          onOverride={override}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {session.current && (
          <Button variant="primary" size="lg" className="flex-1" onClick={next}>
            {nextLabel}
          </Button>
        )}
        {isLocal && (
          <Button variant="ghost" onClick={flag} className={cx(question.flag && 'text-warn')}>
            <Flag className="size-4" /> {question.flag ? 'Flagged' : 'Flag'}
          </Button>
        )}
        <span className="ms-auto hidden text-xs text-muted sm:inline">Keys: 1–4 to answer · Enter for next</span>
      </div>
    </div>
  )
}
