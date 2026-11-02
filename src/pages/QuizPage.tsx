import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { ArrowRight, AudioLines, BookOpen, Check, Ellipsis, Flag, Flame, Gauge, Headphones, ListOrdered, RotateCcw, Shuffle, SkipForward, Volume2, VolumeX, X } from 'lucide-react'
import { Menu, MenuItem, useUi } from '../components/overlays.tsx'
import { Button, Empty, ProgressBar, Spinner, cx } from '../components/ui.tsx'
import { api, isLocal } from '../lib/api.ts'
import { confetti } from '../lib/confetti.ts'
import { fetchExam, useCatalog } from '../lib/data.tsx'
import { cheer, getSound, play, setSound } from '../lib/feedback.ts'
import { accentOf } from '../lib/format.ts'
import { audioUrl, preload, usePlayer } from '../lib/player.ts'
import { streakLine } from '../lib/praise.ts'
import {
  addHistory,
  clearSession,
  loadSession,
  newSession,
  recordActivity,
  reconcile,
  saveSession,
  sessionPoints,
  setShufflePref,
  streakOf,
  type Attempt,
  type Session,
} from '../lib/progress.ts'
import type { Exam, Question } from '../lib/schema.ts'
import { explanationSteps, isAnswerMark, isExplanationMark, questionSteps, stepsFrom } from '../lib/speech.ts'
import AudioSheet from './lesson/AudioSheet.tsx'
import SpeedSheet, { formatSpeed } from './lesson/SpeedSheet.tsx'
import LessonIntro from './quiz/LessonIntro.tsx'
import QuestionCard from './quiz/QuestionCard.tsx'
import Results from './quiz/Results.tsx'

export default function QuizPage() {
  const { subject: slug = '', exam: examId = '' } = useParams()
  const location = useLocation()
  const { catalog } = useCatalog()
  const { confirm, prompt, toast } = useUi()
  const [exam, setExam] = useState<Exam | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Coming from the lesson's "Start the exam" (or pressing Skip) goes straight to the questions.
  const [started, setStarted] = useState(false)
  const [sound, setSoundState] = useState(getSound)
  const subject = catalog?.subjects.find((s) => s.slug === slug)
  // Reading questions aloud (when the exam has question audio): on a tap, or each new question with auto-read.
  const player = usePlayer()
  const [autoRead, setAutoReadState] = useState(getAutoRead)
  const [audioSheet, setAudioSheet] = useState(false)
  const [speedSheet, setSpeedSheet] = useState(false)
  // Local only: show the hidden fully vowelled text the voice reads (Arabic).
  const [vowelled, setVowelled] = useState(false)
  const { stop } = player
  useEffect(() => stop, [slug, examId, stop])

  useEffect(() => {
    let alive = true
    setExam(null)
    setSession(null)
    setError(null)
    setStarted(false)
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
      if (Object.keys(next.results).length || next.current || next.finishedAt || next.skipped?.length) saveSession(slug, examId, next)
    },
    [slug, examId],
  )

  const list = session ? (session.phase === 'main' ? session.order : session.review) : []
  const question = exam && session && !session.finishedAt ? exam.questions.find((q) => q.id === list[session.index]) : undefined

  // Which part was asked for last, so its button shows the spinner while the audio loads.
  const [lastRead, setLastRead] = useState<'question' | 'explanation' | 'answer'>('question')

  /** Reads a question in screen order; call it from a tap (or a key press) so the browser allows sound. */
  const readQuestion = useCallback(
    (q: Question | undefined, s: Session) => {
      const clip = q && exam?.audio?.questions?.[q.id]
      if (!q || !clip) return
      setLastRead('question')
      player.playSteps(audioUrl(slug, examId, clip), questionSteps(q, clip, s.optionOrder[q.id]))
    },
    [exam, player, slug, examId],
  )

  /** Reads only the explanation after answering (a written question's model answer has its own ▶); from a tapped sentence on, if given. */
  const readExplanation = useCallback(
    (q: Question, from?: number) => {
      const clip = exam?.audio?.questions?.[q.id]
      const steps = clip && exam ? explanationSteps(q, clip, exam.lang).filter((s) => isExplanationMark(s.mark)) : []
      if (!clip || !steps.length) return
      setLastRead('explanation')
      player.playSteps(audioUrl(slug, examId, clip), stepsFrom(steps, from))
    },
    [exam, player, slug, examId],
  )

  /** Reads only a written question's model answer and its key points, as soon as they're shown; from a tapped sentence on, if given. */
  const readAnswer = useCallback(
    (q: Question, from?: number) => {
      const clip = exam?.audio?.questions?.[q.id]
      const steps = clip && exam ? explanationSteps(q, clip, exam.lang).filter((s) => isAnswerMark(s.mark)) : []
      if (!clip || !steps.length) return
      setLastRead('answer')
      player.playSteps(audioUrl(slug, examId, clip), stepsFrom(steps, from))
    },
    [exam, player, slug, examId],
  )

  /** Moves on from `from`: to the next question, into the review round, or to the results. */
  const advance = useCallback(
    (from: Session) => {
      if (!exam) return
      window.scrollTo({ top: 0 })
      player.stop()
      const asked = from.phase === 'main' ? from.order : from.review
      let upcoming: Session
      if (from.index < asked.length - 1) upcoming = { ...from, index: from.index + 1, current: null }
      else if (from.phase === 'main' && from.review.length) upcoming = { ...from, phase: 'review', index: 0, current: null }
      else {
        const finishedAt = new Date().toISOString()
        // Skipped questions are left out of the score.
        addHistory(slug, examId, { at: finishedAt, points: sessionPoints(from), total: from.order.length - (from.skipped?.length ?? 0) })
        return update({ ...from, current: null, finishedAt })
      }
      update(upcoming)
      if (autoRead) {
        const ids = upcoming.phase === 'main' ? upcoming.order : upcoming.review
        readQuestion(
          exam.questions.find((q) => q.id === ids[upcoming.index]),
          upcoming,
        )
      }
    },
    [exam, slug, examId, update, player, autoRead, readQuestion],
  )
  const next = useCallback(() => session && advance(session), [session, advance])

  /** Skips the question on screen. In the first pass it's set aside: not asked again, and left out of the score. */
  const skip = useCallback(() => {
    if (!session || session.current || session.finishedAt) return
    const id = (session.phase === 'main' ? session.order : session.review)[session.index]
    advance(session.phase === 'main' ? { ...session, skipped: [...(session.skipped ?? []), id] } : session)
  }, [session, advance])

  // S skips (not while typing an answer).
  useEffect(() => {
    if (!session || session.current || session.finishedAt) return
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement
      if (e.key.toLowerCase() !== 's' || e.ctrlKey || e.metaKey || e.altKey || el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return
      if (document.querySelector('dialog[open]')) return
      e.preventDefault()
      skip()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [session, skip])

  // Fetch the audio of this question and the next one ahead, so reading starts without waiting.
  useEffect(() => {
    if (!exam?.audio?.questions || !session || session.finishedAt) return
    const ids = session.phase === 'main' ? session.order : session.review
    const upcoming = [ids[session.index], ids[session.index + 1] ?? (session.phase === 'main' ? session.review[0] : undefined)]
    for (const id of upcoming) {
      const clip = id ? exam.audio.questions[id] : undefined
      if (clip) preload(audioUrl(slug, examId, clip))
    }
  }, [exam, session, slug, examId])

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

  // Bring the explanation into view after answering (it can sit below the fold on a phone).
  useEffect(() => {
    if (!session?.current) return
    const id = setTimeout(() => document.querySelector('[data-feedback]')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 120)
    return () => clearTimeout(id)
  }, [session?.current])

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
  const lessonUrl = `/s/${slug}/${examId}/lesson`

  const restart = async () => {
    if (!session.finishedAt && Object.keys(session.results).length) {
      const ok = await confirm({ title: 'Start over?', message: 'This attempt is discarded and the questions are reshuffled.', confirmLabel: 'Start over' })
      if (!ok) return
    }
    player.stop()
    clearSession(slug, examId)
    setSession(newSession(exam))
    setStarted(true)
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
    player.stop()
    clearSession(slug, examId)
    setSession(newSession(exam, next))
    setStarted(true)
    window.scrollTo({ top: 0 })
  }

  const fresh = !session.finishedAt && !session.current && !Object.keys(session.results).length && session.phase === 'main'
  const fromLesson = (location.state as { start?: boolean } | null)?.start
  if (exam.lesson && fresh && !started && !fromLesson)
    return (
      <div className="accent-scope mx-auto max-w-2xl space-y-5" style={accent}>
        <TopLink to={`/s/${slug}`} title={exam.title} />
        <LessonIntro exam={exam} subject={subject} examId={examId} onSkip={() => setStarted(true)} />
      </div>
    )

  if (session.finishedAt)
    return (
      <div className="accent-scope mx-auto max-w-2xl" style={accent}>
        <Results exam={exam} session={session} subject={slug} examId={examId} onRestart={restart} />
      </div>
    )

  if (!question) return <Spinner className="mx-auto mt-20 size-6 text-muted" />

  const reviewing = session.phase === 'review'
  const hasAudio = !!exam.audio?.questions && Object.keys(exam.audio.questions).length > 0
  const questionClip = exam.audio?.questions?.[question.id]
  const questionSrc = questionClip ? audioUrl(slug, examId, questionClip) : null

  const answer = (attempt: Attempt) => {
    player.stop()
    const main = session.phase === 'main'
    const updated: Session = {
      ...session,
      current: attempt,
      results: main ? { ...session.results, [question.id]: attempt } : session.results,
      review: main && attempt.points < 1 && !session.review.includes(question.id) ? [...session.review, question.id] : session.review,
    }
    update(updated)
    const right = attempt.points >= 1
    if (!main && right) updated.fixed = [...(session.fixed ?? []), question.id]
    recordActivity('answer', right)
    const run = main && right ? streakOf(updated).current : 0
    if (streakLine(run)) {
      cheer('streak')
      if (run >= 10) confetti({ colors: [accentOf(subject?.color), '#fbbf24', '#fb923c'], count: 45, y: 0.9 })
    } else cheer(right ? 'correct' : 'wrong')
    // With auto-read on, the explanation follows the answer (Continue stops it).
    if (autoRead) readExplanation(question)
  }

  /** "I guessed": a lucky right answer goes to the retry round too (the score keeps the point). */
  const guessed = !reviewing && session.review.includes(question.id) && (session.current?.points ?? 0) >= 1
  const toggleGuess = () =>
    update({ ...session, review: guessed ? session.review.filter((id) => id !== question.id) : [...session.review, question.id] })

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
      toast(reason.trim() ? 'Flagged. It gets fixed on the next generation run' : 'Flag cleared')
    } catch (e) {
      toast((e as Error).message, { tone: 'error' })
    }
  }

  const total = session.order.length
  const answeredMain = Object.keys(session.results).length
  const correct = Object.values(session.results).filter((a) => a.points >= 1).length
  const streak = reviewing ? 0 : streakOf(session).current
  const isLast = session.index === list.length - 1
  const missed = session.review.length
  const nextLabel = !isLast ? 'Continue' : !reviewing && missed ? `Retry ${missed}` : 'See results'
  const right = (session.current?.points ?? 0) >= 1
  // Count what's done early on, what's left past halfway (effort rises as the goal gets close).
  const left = list.length - session.index - (session.current ? 1 : 0)
  const counter = reviewing
    ? `Second try · ${left} left`
    : session.index + 1 <= total / 2
      ? `Question ${session.index + 1} of ${total}`
      : left === 0
        ? 'Last one done'
        : `${left} left`

  return (
    <div className="accent-scope mx-auto max-w-2xl pb-36" style={accent}>
      <div className="sticky top-14 z-10 -mx-4 bg-bg/85 px-4 pb-3 pt-1 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <Link to={`/s/${slug}`} className="-ms-1.5 rounded-full p-1.5 text-muted transition hover:bg-sunken hover:text-ink" aria-label="Leave the exam">
            <X className="size-5" />
          </Link>
          <ProgressBar
            className="flex-1"
            tone={reviewing ? 'warn' : 'accent'}
            value={reviewing ? ((session.index + (session.current ? 1 : 0)) / list.length) * 100 : (answeredMain / total) * 100}
          />
          {streak >= 3 && (
            <span
              key={streak}
              className={cx(
                'flex animate-pop items-center gap-0.5 rounded-full px-2 py-0.5 text-sm font-bold tabular-nums text-flame',
                (streak === 5 || streak >= 10) && 'animate-glow bg-[color-mix(in_oklab,var(--flame)_12%,var(--surface))]',
              )}
              title={`${streak} right in a row`}
            >
              <Flame className="size-5 animate-flicker fill-flame/25" /> {streak}
            </span>
          )}
          <button
            onClick={() => {
              setSound(!sound)
              setSoundState(!sound)
              if (!sound) setTimeout(() => play('correct'), 0)
            }}
            className="rounded-full p-1.5 text-muted transition hover:bg-sunken hover:text-ink active:scale-90"
            aria-label={sound ? 'Mute sounds' : 'Turn sounds on'}
            title={sound ? 'Sounds on' : 'Sounds off'}
          >
            {sound ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
          </button>
          {hasAudio && (
            <button
              onClick={() => {
                setAutoRead(!autoRead)
                setAutoReadState(!autoRead)
                if (!autoRead && !session.current) readQuestion(question, session)
                if (autoRead) player.stop()
              }}
              className={cx(
                'rounded-full p-1.5 transition active:scale-90',
                autoRead ? 'bg-accent text-white shadow-glow' : 'text-muted hover:bg-sunken hover:text-ink',
              )}
              aria-pressed={autoRead}
              aria-label={autoRead ? 'Stop reading questions aloud' : 'Read each question aloud'}
              title={autoRead ? 'Auto-read is on' : 'Auto-read: read each question aloud'}
            >
              <Headphones className="size-5" />
            </button>
          )}
          <Menu trigger={<Ellipsis className="size-5" />}>
            {exam.lesson && (
              <Link to={lessonUrl} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm hover:bg-sunken">
                <BookOpen className="size-4" /> Read the lesson
              </Link>
            )}
            <MenuItem onClick={toggleShuffle}>
              {shuffled ? <ListOrdered className="size-4" /> : <Shuffle className="size-4" />} {shuffled ? 'Put in order' : 'Shuffle questions'}
            </MenuItem>
            <MenuItem onClick={restart}>
              <RotateCcw className="size-4" /> Start over
            </MenuItem>
            {hasAudio && (
              <MenuItem onClick={() => setSpeedSheet(true)}>
                <Gauge className="size-4" /> Reading speed · {formatSpeed(player.speed)}
              </MenuItem>
            )}
            {isLocal && (
              <MenuItem onClick={() => setAudioSheet(true)}>
                <AudioLines className="size-4" /> {hasAudio ? 'Regenerate question audio' : 'Make audio for the questions'}
              </MenuItem>
            )}
            {isLocal && exam.lang === 'ar' && question.spoken && (
              <MenuItem onClick={() => setVowelled(!vowelled)}>
                <span className="w-4 text-center font-bold">ـَ</span> {vowelled ? 'Hide tashkeel' : 'View tashkeel'}
              </MenuItem>
            )}
            {isLocal && (
              <MenuItem onClick={flag}>
                <Flag className={cx('size-4', question.flag && 'text-warn')} /> {question.flag ? 'Edit the flag' : 'Flag this question'}
              </MenuItem>
            )}
          </Menu>
        </div>
        <div className="mt-1.5 flex items-center justify-between text-xs font-medium text-muted">
          <span className={cx(reviewing && 'text-warn')}>{counter}</span>
          {!reviewing && correct > 0 && (
            <span className="flex items-center gap-1 text-good">
              <Check className="size-3.5" strokeWidth={3} /> {correct} right
            </span>
          )}
        </div>
      </div>

      <div
        key={`${session.phase}-${question.id}`}
        dir={exam.lang === 'ar' ? 'rtl' : 'ltr'}
        lang={exam.lang}
        className="mt-3 animate-page-next rounded-[28px] border border-line bg-surface p-5 shadow-soft sm:p-8"
      >
        {isLocal && question.flag && (
          <p dir="ltr" className="mb-4 flex items-center gap-1.5 text-left text-xs font-medium text-warn">
            <Flag className="size-3.5" /> Flagged: {question.flag.reason}
          </p>
        )}
        <QuestionCard
          question={question}
          attempt={session.current}
          optionOrder={session.optionOrder[question.id]}
          reviewing={reviewing}
          onAnswer={answer}
          onOverride={override}
          lang={exam.lang}
          vowelled={vowelled}
          reading={questionSrc && player.src === questionSrc ? player.active : null}
          loading={questionSrc && player.src === questionSrc && player.playing && player.loading ? lastRead : null}
          onRead={questionSrc ? () => readQuestion(question, session) : undefined}
          onReadExplanation={questionClip && explanationSteps(question, questionClip, exam.lang).some((s) => isExplanationMark(s.mark)) ? (from) => readExplanation(question, from) : undefined}
          glossary={exam.glossary}
          onReadAnswer={questionClip && explanationSteps(question, questionClip, exam.lang).some((s) => isAnswerMark(s.mark)) ? (from) => readAnswer(question, from) : undefined}
        />
      </div>

      {!session.current && (
        <div className="mt-4 flex items-center gap-3">
          <p className="hidden text-xs text-muted sm:block">Keys: 1–4 or T / F to answer · S to skip · Enter to continue</p>
          <Button variant="ghost" size="sm" className="ms-auto" onClick={skip} title="Skip this question">
            Skip <SkipForward className="size-4" />
          </Button>
        </div>
      )}

      {session.current && (
        <div className="fixed inset-x-0 bottom-0 z-20 animate-sheet border-t border-line/70 bg-bg/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md">
          <div className="mx-auto flex max-w-2xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <BottomNote right={right} streak={streak} reviewing={reviewing} />
            {right && !reviewing && (
              <button
                onClick={toggleGuess}
                className={cx(
                  'rounded-full border px-3 py-1.5 text-sm font-medium transition active:scale-95',
                  guessed ? 'border-warn/40 bg-warn-soft text-warn' : 'border-line text-muted hover:text-ink',
                )}
                title="Ask it again in the retry round. Your score keeps the point."
              >
                {guessed ? '✓ Retry later' : 'I guessed'}
              </button>
            )}
            <Button size="lg" variant={right ? 'good' : 'ink'} className="min-w-40 flex-1 sm:flex-none" onClick={next} autoFocus>
              {nextLabel} <ArrowRight className="size-5" />
            </Button>
          </div>
        </div>
      )}

      {speedSheet && <SpeedSheet speed={player.speed} onChange={player.setSpeed} onClose={() => setSpeedSheet(false)} />}
      {audioSheet && (
        <AudioSheet
          title="Read the questions aloud"
          description="Your voice server reads each question into its own MP3: the question, then every option on its own, so they can be read in the shuffled order you see, with a pause between options. Tap a question to hear it, or turn on auto-read (the headphones) to hear each new question."
          lang={exam.lang}
          used={Object.values(exam.audio?.questions ?? {})[0]}
          jobs={exam.questions.map((q, i) => ({
            label: `question ${i + 1}`,
            run: (v: string, sp: string | null) => api.recordAudio(slug, examId, 'question', q.id, v, sp),
          }))}
          onClose={() => setAudioSheet(false)}
          onMade={(audio) => {
            setExam({ ...exam, audio: audio ?? undefined })
            setAudioSheet(false)
          }}
        />
      )}
    </div>
  )
}

const AUTO_READ = 'exams:autoread'
function getAutoRead() {
  try {
    return localStorage.getItem(AUTO_READ) === 'on'
  } catch {
    return false
  }
}
function setAutoRead(on: boolean) {
  try {
    localStorage.setItem(AUTO_READ, on ? 'on' : 'off')
  } catch {
    // storage blocked
  }
}

function BottomNote({ right, streak, reviewing }: { right: boolean; streak: number; reviewing: boolean }) {
  const line = right ? streakLine(streak) : null
  if (line)
    return (
      <span className="flex flex-1 animate-pop items-center gap-1.5 font-bold text-flame">
        <Flame className="size-5 animate-flicker fill-flame/25" /> {line}
      </span>
    )
  if (!right && !reviewing) return <span className="flex-1 text-sm text-muted">You’ll get another go at this one at the end.</span>
  return <span className="flex-1" />
}

function TopLink({ to, title }: { to: string; title: string }) {
  return (
    <div className="flex items-center gap-3">
      <Link to={to} className="-ms-1.5 rounded-full p-1.5 text-muted transition hover:bg-sunken hover:text-ink" aria-label="Back to the subject">
        <X className="size-5" />
      </Link>
      <h1 dir="auto" className="min-w-0 flex-1 truncate text-left text-sm font-semibold text-muted">
        {title}
      </h1>
    </div>
  )
}
