// The lesson before an exam: one page at a time, a quick check on some pages, then on to the exam.
// With audio (made locally by the voice server), it can be listened to: the sentence being read is
// highlighted, tapping a sentence jumps there, and listening carries on page after page.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowLeft, ArrowRight, AudioLines, BookOpenCheck, Headphones, Pause, RefreshCw, RotateCcw, X } from 'lucide-react'
import Markdown, { Seg, type Listening } from '../components/Markdown.tsx'
import { Button, Empty, Spinner, cx } from '../components/ui.tsx'
import { api, isLocal } from '../lib/api.ts'
import { useCatalog, fetchExam } from '../lib/data.tsx'
import { audioUrl, preload, usePlayer } from '../lib/player.ts'
import { explanationSteps, questionSteps, stepsFrom } from '../lib/speech.ts'
import { cheer } from '../lib/feedback.ts'
import { accentOf } from '../lib/format.ts'
import { loadLesson, recordActivity, saveLesson, shuffle, type Attempt } from '../lib/progress.ts'
import type { Exam, Question } from '../lib/schema.ts'
import AudioSheet, { type AudioJob } from './lesson/AudioSheet.tsx'
import SpeedSheet, { formatSpeed } from './lesson/SpeedSheet.tsx'
import QuestionCard from './quiz/QuestionCard.tsx'
import Steps from './quiz/Steps.tsx'

export default function LessonPage() {
  const { subject: slug = '', exam: examId = '' } = useParams()
  const navigate = useNavigate()
  const { catalog } = useCatalog()
  const [exam, setExam] = useState<Exam | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const [step, setStep] = useState<1 | -1>(1)
  const [answers, setAnswers] = useState<Record<number, Attempt>>({})
  const [finished, setFinished] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [speedSheet, setSpeedSheet] = useState(false)
  // Which part of the quick check was asked for last (its button shows the spinner while loading).
  const [checkPart, setCheckPart] = useState<'question' | 'explanation'>('question')
  // Local only: show the hidden fully vowelled text the voice reads (Arabic lessons).
  const [vowelled, setVowelled] = useState(false)
  const player = usePlayer()
  // On while you're listening: turning the page carries on reading the next one.
  const listening = useRef(false)
  const subject = catalog?.subjects.find((s) => s.slug === slug)
  const lesson = exam?.lesson
  const examUrl = `/s/${slug}/${examId}`
  const pageAudio = exam?.audio?.pages[page] ?? null
  const src = pageAudio ? audioUrl(slug, examId, pageAudio) : null

  const { stop } = player
  useEffect(() => {
    listening.current = false
    return stop
  }, [slug, examId, stop])

  useEffect(() => {
    let alive = true
    setExam(null)
    setError(null)
    setAnswers({})
    setFinished(false)
    fetchExam(slug, examId)
      .then((ex) => {
        if (!alive) return
        const saved = loadLesson(slug, examId)
        setExam(ex)
        // Pick up where you stopped; a finished lesson starts again from the top.
        setPage(saved && !saved.doneAt ? Math.min(saved.page, (ex.lesson?.pages.length ?? 1) - 1) : 0)
      })
      .catch((e: Error) => alive && setError(e.message))
    return () => {
      alive = false
    }
  }, [slug, examId])

  // Each multiple-choice check gets its options shuffled once.
  const checks = useMemo(
    () =>
      lesson?.pages.map((p, i): Question | null =>
        p.check ? ({ ...p.check, id: `page-${i + 1}` } as Question) : null,
      ) ?? [],
    [lesson],
  )
  const orders = useMemo(
    () => checks.map((c) => (c?.type === 'mcq' ? shuffle(c.options.map((_, i) => i)) : undefined)),
    [checks],
  )

  const go = useCallback(
    (to: number) => {
      if (!lesson) return
      setStep(to > page ? 1 : -1)
      setPage(to)
      saveLesson(slug, examId, { ...loadLesson(slug, examId), page: to })
      window.scrollTo({ top: 0 })
      // Started from the tap that turned the page, so the browser lets it play.
      const next = exam?.audio?.pages[to]
      if (listening.current && next) player.play(audioUrl(slug, examId, next), next.starts, 0)
      else player.stop()
    },
    [lesson, exam, page, slug, examId, player],
  )

  const finish = useCallback(() => {
    if (!lesson) return
    saveLesson(slug, examId, { page: lesson.pages.length - 1, doneAt: new Date().toISOString() })
    recordActivity('lesson')
    listening.current = false
    stop()
    setFinished(true)
    window.scrollTo({ top: 0 })
    cheer('complete') // confetti is saved for strong exam results
  }, [lesson, slug, examId, stop])

  // Fetch this page's audio, its quick check and the next page ahead, so listening carries on without waiting.
  useEffect(() => {
    const audio = exam?.audio
    if (!audio) return
    for (const clip of [audio.pages[page], audio.checks?.[page], audio.pages[page + 1]]) if (clip) preload(audioUrl(slug, examId, clip))
  }, [exam, page, slug, examId])

  // Keep the sentence being read on screen (below the top bar, above the bottom bar).
  const reading = player.src === src ? player.active : null
  useEffect(() => {
    if (reading === null) return
    const el = document.querySelector(`article [data-seg="${reading}"]`)
    const box = el?.getBoundingClientRect()
    if (box && (box.top < 130 || box.bottom > innerHeight - 110)) el!.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [reading])

  const last = lesson ? page === lesson.pages.length - 1 : false
  const next = useCallback(() => (last ? finish() : go(page + 1)), [last, finish, go, page])

  // → and Enter turn the page, ← goes back (not while typing or while a dialog is open).
  useEffect(() => {
    if (finished || !lesson) return
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || document.querySelector('dialog[open]')) return
      if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault()
        next()
      } else if (e.key === 'ArrowLeft' && page > 0) go(page - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [finished, lesson, next, go, page])

  if (error)
    return (
      <Empty icon="🤷" title="Couldn't open this lesson">
        {error}.{' '}
        <Link to={`/s/${slug}`} className="text-accent-ink underline">
          Back to the subject
        </Link>
      </Empty>
    )
  if (!exam) return <Spinner className="mx-auto mt-20 size-6 text-muted" />
  if (!lesson)
    return (
      <Empty icon="📖" title="This exam has no lesson">
        <Link to={examUrl} className="text-accent-ink underline">
          Go to the exam
        </Link>
      </Empty>
    )

  const accent = { '--accent': accentOf(subject?.color) } as CSSProperties
  const series = lesson.part && lesson.parts ? `Part ${lesson.part} of ${lesson.parts}` : null
  const current = lesson.pages[page]
  const shown = vowelled && current.spoken ? current.spoken : current
  const check = checks[page]
  const answered = Object.values(answers)
  const right = answered.filter((a) => a.points >= 1).length

  const playing = player.playing && player.src === src
  const checkClip = exam.audio?.checks?.[page] ?? null
  const checkSrc = checkClip ? audioUrl(slug, examId, checkClip) : null
  // Making the lesson's audio: every page, then every quick check.
  const lessonJobs: AudioJob[] = [
    ...lesson.pages.map((_, i) => ({ label: `page ${i + 1}`, run: (v: string, sp: string | null) => api.recordAudio(slug, examId, 'page', i, v, sp) })),
    ...lesson.pages.flatMap((p, i) =>
      p.check ? [{ label: `the quick check on page ${i + 1}`, run: (v: string, sp: string | null) => api.recordAudio(slug, examId, 'check', i, v, sp) }] : [],
    ),
  ]
  const listen = () => {
    if (!src || !pageAudio) return setSheet(true)
    if (playing) {
      listening.current = false
      return player.pause()
    }
    listening.current = true
    // After a pause, pick up at the start of the sentence it stopped in.
    player.play(src, pageAudio.starts, reading ?? 0)
  }
  const marks: Listening = {
    active: reading,
    onSeek:
      src && pageAudio
        ? (seg) => {
            listening.current = true
            player.play(src, pageAudio.starts, seg)
          }
        : undefined,
  }

  if (finished)
    return (
      <div className="accent-scope mx-auto max-w-2xl" style={accent}>
        <div className="animate-rise rounded-[28px] border border-line bg-surface px-6 py-8 text-center shadow-soft sm:px-10">
          <Steps lessonDone />
          <div className="mx-auto mt-7 grid size-20 animate-pop place-items-center rounded-full bg-good text-white shadow-[0_10px_28px_-10px_var(--good)] [animation-delay:150ms]">
            <BookOpenCheck className="size-10" strokeWidth={1.75} />
          </div>
          <p className="mt-6 text-sm font-semibold uppercase tracking-wider text-accent-ink">Lesson complete</p>
          <h1 dir="auto" className="mx-auto mt-2 max-w-md text-balance text-2xl font-bold tracking-tight">
            {exam.title}
          </h1>
          <p className="mt-3 text-muted">
            {lesson.pages.length} pages read
            {right > 0 && (
              <>
                {' '}
                · {right} of {answered.length} quick checks right
              </>
            )}
          </p>
          <p className="mt-1 text-muted">Step 2: see how much stuck. The exam has {exam.questions.length} questions.</p>
          <div className="mx-auto mt-8 flex max-w-sm flex-col gap-2.5">
            <Button variant="primary" size="lg" onClick={() => navigate(examUrl, { state: { start: true } })}>
              Start the exam <ArrowRight className="size-5" />
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setFinished(false)
                go(0)
              }}
            >
              <RotateCcw className="size-4" /> Read it again
            </Button>
          </div>
        </div>
      </div>
    )

  return (
    <div className="accent-scope mx-auto max-w-2xl pb-28" style={accent}>
      <div className="sticky top-14 z-10 -mx-4 bg-bg/85 px-4 pb-3 pt-1 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <Link to={examUrl} className="-ms-1.5 rounded-full p-1.5 text-muted transition hover:bg-sunken hover:text-ink" aria-label="Close the lesson">
            <X className="size-5" />
          </Link>
          <div className="flex flex-1 gap-1.5" aria-label={`Page ${page + 1} of ${lesson.pages.length}`}>
            {lesson.pages.map((_, i) => (
              <button
                key={i}
                onClick={() => i !== page && go(i)}
                className="group h-5 flex-1 py-2"
                aria-label={`Page ${i + 1}`}
              >
                <span className="block h-1.5 overflow-hidden rounded-full bg-sunken">
                  <span
                    className={cx('block h-full rounded-full bg-accent transition-[width] duration-500 ease-out-expo', i <= page ? 'w-full' : 'w-0')}
                  />
                </span>
              </button>
            ))}
          </div>
          <span className="text-xs font-medium tabular-nums text-muted">
            {page + 1}/{lesson.pages.length}
          </span>
          {isLocal && exam.lang === 'ar' && current.spoken && (
            <button
              onClick={() => setVowelled(!vowelled)}
              className={cx(
                'rounded-full px-2.5 py-1 text-sm font-semibold transition active:scale-95',
                vowelled ? 'bg-accent text-white' : 'bg-sunken text-muted hover:text-ink',
              )}
              aria-pressed={vowelled}
              title="View the hidden text the voice reads, with full tashkeel (only on this PC)"
            >
              تشكيل
            </button>
          )}
        </div>
      </div>

      <article
        key={page}
        dir={exam.lang === 'ar' ? 'rtl' : 'ltr'}
        lang={exam.lang}
        className={cx('mt-3 space-y-6', step === 1 ? 'animate-page-next' : 'animate-page-prev')}
      >
        <header className="space-y-2">
          <p dir="ltr" className="text-left text-xs font-semibold uppercase tracking-wider text-accent-ink">
            Lesson{series && ` · ${series}`}
          </p>
          <h1 className="text-[1.65rem] font-bold leading-tight tracking-tight sm:text-3xl">
            <Seg n={0} listening={marks}>
              {shown.title}
            </Seg>
          </h1>
          {shown !== current && (
            <p dir="ltr" className="text-left text-xs font-medium text-accent-ink">
              Viewing the fully vowelled text the voice reads. Only on this PC.
            </p>
          )}
        </header>

        <Markdown text={shown.body} firstSeg={1} listening={marks} className="lesson-text" glossary={exam.glossary} />

        {check && (
          <section className="space-y-4 rounded-3xl border border-line bg-surface p-5 shadow-soft sm:p-6">
            <p dir="ltr" className="flex items-center gap-2 text-left text-xs font-semibold uppercase tracking-wider text-accent-ink">
              <span className="grid size-5 place-items-center rounded-full bg-accent text-[11px] text-white">?</span> Quick check
            </p>
            <QuestionCard
              key={check.id}
              question={check}
              attempt={answers[page] ?? null}
              optionOrder={orders[page]}
              reviewing={false}
              lang={exam.lang}
              vowelled={vowelled}
              reading={checkSrc && player.src === checkSrc ? player.active : null}
              loading={checkSrc && player.src === checkSrc && player.playing && player.loading ? checkPart : null}
              onRead={
                checkSrc && checkClip
                  ? () => {
                      listening.current = false
                      setCheckPart('question')
                      player.playSteps(checkSrc, questionSteps(check, checkClip, orders[page]))
                    }
                  : undefined
              }
              onReadExplanation={
                checkSrc && checkClip && explanationSteps(check, checkClip, exam.lang).length
                  ? (from) => {
                      listening.current = false
                      setCheckPart('explanation')
                      player.playSteps(checkSrc, stepsFrom(explanationSteps(check, checkClip, exam.lang), from))
                    }
                  : undefined
              }
              onAnswer={(attempt) => {
                if (player.src === checkSrc) player.stop()
                setAnswers((a) => ({ ...a, [page]: attempt }))
                recordActivity('answer', attempt.points >= 1)
                cheer(attempt.points >= 1 ? 'correct' : 'wrong')
              }}
              onOverride={() => {}}
            />
          </section>
        )}
      </article>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-line/70 bg-bg/90 backdrop-blur-md pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <Button size="icon-lg" variant="secondary" onClick={() => go(page - 1)} disabled={page === 0} aria-label="Previous page">
            <ArrowLeft className="size-5" />
          </Button>
          {src ? (
            // Listen / pause, the reading speed, and (on this PC) regenerating with another voice.
            <div className="flex h-14 items-stretch overflow-hidden rounded-2xl border border-line bg-surface shadow-soft">
              <button
                onClick={listen}
                className={cx('flex items-center gap-2 px-3.5 font-semibold transition active:scale-95', playing && 'text-accent-ink')}
                aria-label={playing ? 'Pause' : 'Listen'}
              >
                {playing && player.loading ? <Spinner className="size-5" /> : playing ? <Pause className="size-5 fill-current" /> : <Headphones className="size-5" />}
                <span className="hidden min-[420px]:inline">{playing ? (player.loading ? 'Loading' : 'Pause') : reading !== null ? 'Resume' : 'Listen'}</span>
              </button>
              <button
                onClick={() => setSpeedSheet(true)}
                className="border-s border-line px-3 text-sm font-semibold tabular-nums text-muted transition hover:text-ink active:scale-95"
                aria-label={`Reading speed ${formatSpeed(player.speed)}`}
              >
                {formatSpeed(player.speed)}
              </button>
              {isLocal && (
                <button
                  onClick={() => setSheet(true)}
                  className="border-s border-line px-3 text-muted transition hover:text-ink active:scale-95"
                  aria-label="Regenerate the audio"
                  title="Regenerate with another voice"
                >
                  <RefreshCw className="size-4" />
                </button>
              )}
            </div>
          ) : (
            isLocal && (
              <Button size="lg" variant="secondary" onClick={() => setSheet(true)} className="px-4" aria-label="Make audio">
                <AudioLines className="size-5" /> <span className="hidden min-[420px]:inline">Make audio</span>
              </Button>
            )
          )}
          <Button size="lg" variant="primary" className="flex-1" onClick={next}>
            {last ? (
              <>
                Finish<span className="hidden min-[440px]:inline"> the lesson</span>
              </>
            ) : (
              'Next'
            )}{' '}
            <ArrowRight className="size-5" />
          </Button>
        </div>
      </div>

      {speedSheet && <SpeedSheet speed={player.speed} onChange={player.setSpeed} onClose={() => setSpeedSheet(false)} />}

      {sheet && (
        <AudioSheet
          title="Listen to this lesson"
          description="Your voice server reads each lesson page into its own MP3, and each quick check into a separate one. While a page plays, the sentence being read lights up, and tapping any sentence jumps there. Tap a quick check to hear it with its options."
          lang={exam.lang}
          used={exam.audio?.pages.find(Boolean)}
          jobs={lessonJobs}
          onClose={() => setSheet(false)}
          onMade={(audio) => {
            setExam({ ...exam, audio: audio ?? undefined })
            setSheet(false)
            const a = audio?.pages[page]
            if (a) {
              listening.current = true
              player.play(audioUrl(slug, examId, a), a.starts, 0)
            }
          }}
        />
      )}
    </div>
  )
}
