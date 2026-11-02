import { Fragment, useEffect, useState } from 'react'
import { AudioLines, BookOpen, Check, CircleCheck, CircleX, Eye, Info, Lightbulb, Volume2, X } from 'lucide-react'
import { Glossed, GlossaryScope } from '../../components/Glossed.tsx'
import { Seg } from '../../components/Markdown.tsx'
import { Badge, Button, Spinner, cx, inputClass } from '../../components/ui.tsx'
import { BLANK } from '../../lib/checks.ts'
import { gradeFill } from '../../lib/grading.ts'
import { sentences } from '../../lib/markdown.ts'
import { praiseFor } from '../../lib/praise.ts'
import type { Attempt } from '../../lib/progress.ts'
import type { Fill, GlossaryEntry, Lang, Mcq, Question, Tf, Written } from '../../lib/schema.ts'
import { visible } from '../../lib/text.ts'
import { EXPLANATION, MODEL_ANSWER, OPTION_KEYS, isAnswerMark, isExplanationMark, keyPointMark } from '../../lib/speech.ts'

type Props = {
  question: Question
  attempt: Attempt | null
  optionOrder?: number[]
  reviewing: boolean
  onAnswer: (a: Attempt) => void
  onOverride: () => void
  /** The exam's language: Arabic options are keyed أ ب ج د. */
  lang?: Lang
  /** What the voice is reading now: 0 = the question, n = option n-1 (null = nothing). */
  reading?: number | null
  /** Reads the question aloud (only when it has audio). */
  onRead?: () => void
  /** Reads the explanation aloud, after answering: from the tapped sentence's mark on, if given. */
  onReadExplanation?: (from?: number) => void
  /** Reads a written question's model answer and key points aloud, once they're shown: from the tapped sentence's mark on, if given. */
  onReadAnswer?: (from?: number) => void
  /** Which part's audio is loading (a spinner shows on its read button). */
  loading?: 'question' | 'explanation' | 'answer' | null
  /** Local only: show the fully vowelled text the voice reads instead (Arabic). */
  vowelled?: boolean
  /** The exam's hard words: underlined once the question is answered (so a definition never gives an answer away). */
  glossary?: GlossaryEntry[]
}

/** Text as shown, or its vowelled spoken copy when `vowelled` is on. */
const shownText = (q: Question, vowelled?: boolean) => (vowelled && q.spoken ? q.spoken.question : q.question)
const shownOption = (q: Mcq, i: number, vowelled?: boolean) => (vowelled && q.spoken?.options?.[i]) || q.options[i]
const READING = 'rounded-lg bg-accent/15 shadow-[0_0_0_4px_color-mix(in_oklab,var(--accent)_15%,transparent)] transition-colors'
const DIFFICULTY = { easy: 1, medium: 2, hard: 3 } as const

const typingInField = () => {
  const el = document.activeElement
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || !!document.querySelector('dialog[open]')
}

/** Renders one question; `dir="auto"` blocks let Arabic content flow right-to-left inside the English UI. */
export default function QuestionCard(props: Props) {
  const { question: q, attempt, reviewing, reading, onRead, vowelled, loading, glossary } = props
  const level = q.difficulty ? DIFFICULTY[q.difficulty] : 0
  // In reading order, the model answer, key points and explanation sentence by sentence (as <Sentences> shows them).
  // A written question's model answer is already out once it's shown, so it underlines right away.
  const glossable = [
    ...(attempt ? [shownText(q, vowelled)] : []),
    ...(q.type === 'written' ? [q.modelAnswer, ...(q.keyPoints ?? [])].flatMap(sentenceTexts) : []),
    ...(attempt && q.explanation ? sentenceTexts(q.explanation) : []),
  ]
  return (
    <GlossaryScope glossary={glossary} texts={glossable}>
      <div className="space-y-6">
        {(q.category || level > 0 || reviewing || onRead) && (
          <div className="flex flex-wrap items-center gap-2">
            {q.category && (
              <Badge tone="accent">
                <span dir="auto">{q.category}</span>
              </Badge>
            )}
            {level > 0 && (
              <span className="inline-flex items-center gap-1 text-xs font-medium capitalize text-muted" title={`${q.difficulty} question`}>
                {[1, 2, 3].map((i) => (
                  <span key={i} className={cx('size-1.5 rounded-full', i <= level ? 'bg-accent' : 'bg-line')} />
                ))}
                <span className="ms-0.5">{q.difficulty}</span>
              </span>
            )}
            {reviewing && <Badge tone="warn">Second try · doesn't change your score</Badge>}
            {onRead && (
              <button
                onClick={onRead}
                className={cx(
                  'ms-auto grid size-9 place-items-center rounded-full transition active:scale-90',
                  (reading != null && reading < EXPLANATION) || loading === 'question' ? 'bg-accent text-white' : 'bg-sunken text-muted hover:text-ink',
                )}
                aria-label="Read the question aloud"
                title="Read it aloud"
              >
                {loading === 'question' ? (
                  <Spinner className="size-4" />
                ) : reading != null && reading < EXPLANATION ? (
                  <AudioLines className="size-4 animate-pulse" />
                ) : (
                  <Volume2 className="size-4" />
                )}
              </button>
            )}
          </div>
        )}

        {q.type !== 'fill' && (
          <p
            dir="auto"
            onClick={onRead}
            className={cx(
              'whitespace-pre-line text-[1.3rem] font-semibold leading-snug tracking-tight sm:text-2xl sm:leading-snug',
              onRead && 'cursor-pointer',
              reading === 0 && READING,
            )}
          >
            <Glossed text={shownText(q, vowelled)} />
          </p>
        )}

        {q.type === 'mcq' && <McqBody {...props} question={q} />}
        {q.type === 'tf' && <TfBody {...props} question={q} />}
        {q.type === 'fill' && <FillBody {...props} question={q} />}
        {q.type === 'written' && <WrittenBody {...props} question={q} />}

        {attempt && <Feedback question={q} attempt={attempt} reading={reading} onRead={props.onReadExplanation} loading={loading === 'explanation'} />}
      </div>
    </GlossaryScope>
  )
}

type OptionState = 'idle' | 'correct' | 'wrong' | 'answer' | 'dim'

/** correct = you picked it and it's right; wrong = you picked it and it isn't; answer = the right one you missed. */
function optionClass(state: OptionState) {
  return cx(
    'group flex w-full items-center gap-3.5 rounded-2xl border-2 p-3.5 text-start transition-[transform,background-color,border-color,opacity,box-shadow] duration-200 ease-out-expo sm:p-4',
    state === 'idle' && 'border-line bg-surface hover:-translate-y-0.5 hover:border-accent/60 hover:shadow-soft active:translate-y-0 active:scale-[0.985]',
    state === 'correct' && 'animate-bump border-good bg-good-soft shadow-[0_8px_24px_-12px_var(--good)]',
    state === 'wrong' && 'border-bad bg-bad-soft',
    state === 'answer' && 'border-good/70 bg-good-soft/60',
    state === 'dim' && 'border-line bg-surface opacity-45',
  )
}

function Key({ state, children }: { state: OptionState; children: string }) {
  return (
    <span
      className={cx(
        'grid size-9 shrink-0 place-items-center rounded-xl text-sm font-bold transition-colors duration-200',
        state === 'correct' || state === 'answer' ? 'bg-good text-white' : state === 'wrong' ? 'bg-bad text-white' : 'bg-sunken text-muted group-hover:bg-accent-soft group-hover:text-accent-ink',
      )}
    >
      {state === 'correct' || state === 'answer' ? <Check className="size-5 animate-pop" strokeWidth={3} /> : state === 'wrong' ? <X className="size-5 animate-pop" strokeWidth={3} /> : children}
    </span>
  )
}

function McqBody({ question: q, attempt, optionOrder, onAnswer, lang = 'en', reading, vowelled }: Props & { question: Mcq }) {
  const order = optionOrder ?? q.options.map((_, i) => i)
  const keys = OPTION_KEYS[lang]
  const choose = (original: number) =>
    !attempt && onAnswer({ points: original === q.correctAnswer ? 1 : 0, response: { type: 'mcq', choice: original } })

  useEffect(() => {
    if (attempt) return
    const onKey = (e: KeyboardEvent) => {
      if (typingInField() || e.ctrlKey || e.metaKey || e.altKey) return
      let pos = '123456'.indexOf(e.key)
      if (pos < 0) pos = 'abcdef'.indexOf(e.key.toLowerCase())
      if (pos >= 0 && pos < order.length) choose(order[pos])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const chosen = attempt?.response.type === 'mcq' ? attempt.response.choice : null
  return (
    <div className="space-y-2.5">
      {order.map((original, pos) => {
        const isAnswer = original === q.correctAnswer
        const state: OptionState = !attempt ? 'idle' : original === chosen ? (isAnswer ? 'correct' : 'wrong') : isAnswer ? 'answer' : 'dim'
        return (
          <button
            key={original}
            disabled={!!attempt}
            onClick={() => choose(original)}
            className={cx(optionClass(state), 'animate-rise', !attempt && reading === original + 1 && 'border-accent bg-accent-soft shadow-glow')}
            style={{ animationDelay: attempt ? undefined : `${pos * 45}ms` }}
          >
            <Key state={state}>{keys[pos]}</Key>
            <span dir="auto" className="flex-1 text-[1.02rem] leading-relaxed">
              {shownOption(q, original, vowelled)}
            </span>
          </button>
        )
      })}
    </div>
  )
}

function TfBody({ question: q, attempt, onAnswer }: Props & { question: Tf }) {
  const choose = (value: boolean) => !attempt && onAnswer({ points: value === q.answer ? 1 : 0, response: { type: 'tf', value } })

  useEffect(() => {
    if (attempt) return
    const onKey = (e: KeyboardEvent) => {
      if (typingInField() || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === '1' || e.key.toLowerCase() === 't') choose(true)
      if (e.key === '2' || e.key.toLowerCase() === 'f') choose(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const chosen = attempt?.response.type === 'tf' ? attempt.response.value : null
  return (
    <div className="grid grid-cols-2 gap-3">
      {[true, false].map((value) => {
        const isAnswer = value === q.answer
        const state: OptionState = !attempt ? 'idle' : value === chosen ? (isAnswer ? 'correct' : 'wrong') : isAnswer ? 'answer' : 'dim'
        return (
          <button
            key={String(value)}
            disabled={!!attempt}
            onClick={() => choose(value)}
            className={cx(optionClass(state), 'flex-col justify-center gap-2 py-6 text-lg font-semibold')}
          >
            {/* Before answering the icons just name the choice; after, ✓ marks the right one and ✗ your miss. */}
            <span
              className={cx(
                'grid size-11 place-items-center rounded-full transition-colors',
                state === 'correct' || state === 'answer' ? 'bg-good text-white' : state === 'wrong' ? 'bg-bad text-white' : 'bg-sunken text-muted',
              )}
            >
              {state === 'correct' || state === 'answer' ? (
                <Check className="size-6 animate-pop" strokeWidth={3} />
              ) : state === 'wrong' ? (
                <X className="size-6 animate-pop" strokeWidth={3} />
              ) : value ? (
                <Check className="size-6" strokeWidth={3} />
              ) : (
                <X className="size-6" strokeWidth={3} />
              )}
            </span>
            {value ? 'True' : 'False'}
          </button>
        )
      })}
    </div>
  )
}

function FillBody({ question: q, attempt, onAnswer, onOverride, reading, vowelled }: Props & { question: Fill }) {
  const parts = shownText(q, vowelled).split(BLANK)
  const [values, setValues] = useState<string[]>(() => (attempt?.response.type === 'fill' ? attempt.response.values : q.answers.map(() => '')))
  const graded = attempt ? gradeFill(values, q.answers) : null
  // Hints, one step per tap: Claude's clue for each blank (when it has them), then each answer's first letter and length.
  const steps = q.hints?.length ? 2 : 1
  const [hint, setHint] = useState(0)
  const clues = hint >= 1 && steps === 2 ? q.hints : null
  const letters = hint >= steps ? q.answers.map((a) => letterHint([a].flat()[0])) : null

  const check = () => {
    if (attempt || values.every((v) => !v.trim())) return
    onAnswer({ points: gradeFill(values, q.answers).points, response: { type: 'fill', values } })
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault()
        check()
      }}
    >
      <p dir="auto" className={cx('whitespace-pre-line text-[1.3rem] font-semibold leading-[2.5] tracking-tight sm:text-2xl sm:leading-[2.4]', reading === 0 && READING)}>
        {parts.map((part, i) => (
          <Fragment key={i}>
            {part}
            {i < parts.length - 1 && (
              <input
                dir="auto"
                autoFocus={i === 0 && !attempt}
                disabled={!!attempt}
                value={values[i] ?? ''}
                placeholder="type…"
                onChange={(e) => setValues(values.map((v, j) => (j === i ? e.target.value : v)))}
                className={cx(
                  'mx-1 inline-block w-40 rounded-xl border-2 bg-surface px-2.5 py-0.5 align-middle text-base font-medium outline-none transition sm:w-48',
                  !graded && 'border-line focus:border-accent focus:ring-4 focus:ring-accent/15',
                  graded && (graded.blanks[i].points === 1 ? 'border-good bg-good-soft' : graded.blanks[i].points > 0 ? 'border-warn bg-warn-soft' : 'border-bad bg-bad-soft'),
                )}
              />
            )}
          </Fragment>
        ))}
      </p>
      {(clues || letters) && (
        <div className="animate-rise space-y-1.5 rounded-2xl border border-warn/25 bg-warn-soft p-3.5 text-sm">
          {q.answers.map((_, i) => (
            <div key={i} className="flex gap-2">
              <Lightbulb className="mt-0.5 size-4 shrink-0 text-warn" />
              <span dir="auto" className="min-w-0">
                {q.answers.length > 1 && <b>{i + 1}. </b>}
                {clues?.[i]}
                {letters && <span className={cx('font-mono whitespace-nowrap', clues && 'mt-0.5 block')}>{letters[i]}</span>}
              </span>
            </div>
          ))}
        </div>
      )}
      {!attempt && (
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" size="lg" className="flex-1 sm:flex-none" disabled={values.every((v) => !v.trim())}>
            Check
          </Button>
          {hint < steps && (
            <Button size="lg" variant="ghost" onClick={() => setHint(hint + 1)}>
              <Lightbulb className="size-5" /> {hint ? 'Another hint' : 'Hint'}
            </Button>
          )}
        </div>
      )}
      {graded && (
        <div className="space-y-2">
          {graded.blanks.map((b, i) => {
            const accepted = Array.isArray(q.answers[i]) ? (q.answers[i] as string[]) : [q.answers[i] as string]
            const color = b.points === 1 ? 'text-good' : b.points > 0 ? 'text-warn' : 'text-bad'
            return (
              <div key={i} className="animate-rise rounded-2xl border border-line bg-surface p-3.5 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {graded.blanks.length > 1 && <span className="font-semibold text-muted">{i + 1}.</span>}
                  <span>
                    You wrote:{' '}
                    <b dir="auto" className={color}>
                      {values[i]?.trim() || '—'}
                    </b>
                  </span>
                  <span>
                    Answer: <b dir="auto">{accepted[0]}</b>
                  </span>
                  <Badge tone={b.points === 1 ? 'good' : b.points > 0 ? 'warn' : 'bad'}>{Math.round(b.similarity * 100)}% match</Badge>
                </div>
                {accepted.length > 1 && (
                  <div dir="auto" className="mt-1 text-xs text-muted">
                    Also accepted: {accepted.slice(1).join(' · ')}
                  </div>
                )}
              </div>
            )
          })}
          {attempt && attempt.points < 1 && (
            <Button size="sm" variant="ghost" onClick={onOverride}>
              I was right, count it
            </Button>
          )}
        </div>
      )}
    </form>
  )
}

function WrittenBody({ question: q, attempt, onAnswer, reading, onReadAnswer, loading }: Props & { question: Written }) {
  const [text, setText] = useState(attempt?.response.type === 'written' ? attempt.response.text : '')
  const [shown, setShown] = useState(!!attempt)
  const grade = (points: number) => onAnswer({ points, response: { type: 'written', text } })

  return (
    <div className="space-y-4">
      <textarea
        dir="auto"
        rows={5}
        className={cx(inputClass, 'text-base leading-relaxed')}
        value={text}
        disabled={!!attempt}
        placeholder="Write your answer here (optional)…"
        onChange={(e) => setText(e.target.value)}
      />
      {!shown ? (
        <Button variant="primary" size="lg" className="w-full sm:w-auto" onClick={() => setShown(true)}>
          <Eye className="size-5" /> Show the model answer
        </Button>
      ) : (
        <div className="animate-rise space-y-3 rounded-3xl border border-line bg-sunken/70 p-5">
          <div className="flex items-center gap-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted">Model answer</div>
            {onReadAnswer && (
              <button
                onClick={() => onReadAnswer()}
                className={cx(
                  'ms-auto grid size-9 shrink-0 place-items-center rounded-full transition active:scale-90',
                  isAnswerMark(reading) || loading === 'answer' ? 'bg-accent text-white' : 'bg-surface/70 text-muted hover:text-ink',
                )}
                aria-label="Read the model answer aloud"
                title="Read it aloud"
              >
                {loading === 'answer' ? <Spinner className="size-4" /> : isAnswerMark(reading) ? <AudioLines className="size-4 animate-pulse" /> : <Volume2 className="size-4" />}
              </button>
            )}
          </div>
          <div dir="auto" className="whitespace-pre-line leading-relaxed">
            <Sentences text={q.modelAnswer} mark={MODEL_ANSWER} reading={reading} onRead={onReadAnswer} />
          </div>
          {q.keyPoints?.length ? (
            <>
              <div className="pt-1 text-xs font-semibold uppercase tracking-wider text-muted">Key points</div>
              <ul dir="auto" className="space-y-1.5">
                {q.keyPoints.map((p, i) => (
                  <li key={p} className="flex gap-2">
                    <CircleCheck className="mt-0.5 size-4 shrink-0 text-accent" />
                    <span>
                      <Sentences text={p} mark={keyPointMark(i)} reading={reading} onRead={onReadAnswer} />
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {!attempt && (
            <div className="space-y-2.5 border-t border-line pt-4">
              <div className="text-sm font-semibold">How did you do?</div>
              <div className="grid grid-cols-3 gap-2">
                <Button className="h-auto flex-col py-3" onClick={() => grade(1)}>
                  <span className="text-xl">✅</span> Got it
                </Button>
                <Button className="h-auto flex-col py-3" onClick={() => grade(0.5)}>
                  <span className="text-xl">🟡</span> Partly
                </Button>
                <Button className="h-auto flex-col py-3" onClick={() => grade(0)}>
                  <span className="text-xl">❌</span> Missed
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const sentenceTexts = (text: string) => sentences(text).map((s) => s.text)

/**
 * Text read after answering, one sentence at a time as the voice reads it (sentence n has mark `mark` + n, see
 * src/lib/speech.ts): the one being read is highlighted, and tapping one reads on from there.
 */
function Sentences({ text, mark, reading, onRead }: { text: string; mark: number; reading?: number | null; onRead?: (from: number) => void }) {
  return sentences(text).map((s, n) => (
    <Fragment key={n}>
      {n > 0 && (s.br ? '\n' : ' ')}
      <Seg n={mark + n} listening={{ active: reading ?? null, onSeek: onRead }}>
        <Glossed text={s.text} />
      </Seg>
    </Fragment>
  ))
}

function Feedback({
  question: q,
  attempt,
  reading,
  onRead,
  loading,
}: {
  question: Question
  attempt: Attempt
  reading?: number | null
  onRead?: (from?: number) => void
  loading?: boolean
}) {
  // Self-graded written answers already show everything unless there's an explanation, a source or audio.
  if (q.type === 'written' && !q.explanation && !q.topic && !q.source && !onRead) return null
  const explaining = isExplanationMark(reading)
  const tone = attempt.points >= 1 ? 'good' : attempt.points > 0 ? 'warn' : 'bad'
  const Icon = tone === 'good' ? CircleCheck : tone === 'warn' ? Info : CircleX
  return (
    <div
      data-feedback
      className={cx(
        'animate-sheet space-y-3 rounded-3xl border p-5',
        tone === 'good' && 'border-good/25 bg-good-soft',
        tone === 'warn' && 'border-warn/25 bg-warn-soft',
        tone === 'bad' && 'border-bad/25 bg-bad-soft',
      )}
    >
      <div className={cx('flex items-center gap-2 text-[1.05rem] font-bold', tone === 'good' ? 'text-good' : tone === 'warn' ? 'text-warn' : 'text-bad')}>
        <Icon className="size-5 shrink-0 animate-pop" strokeWidth={2.5} /> {praiseFor(q.id, attempt.points)}
        {onRead && (
          <button
            onClick={() => onRead()}
            className={cx(
              'ms-auto grid size-9 shrink-0 place-items-center rounded-full transition active:scale-90',
              explaining || loading ? 'bg-accent text-white' : 'bg-surface/70 text-muted hover:text-ink',
            )}
            aria-label="Read the explanation aloud"
            title="Read it aloud"
          >
            {loading ? <Spinner className="size-4" /> : explaining ? <AudioLines className="size-4 animate-pulse" /> : <Volume2 className="size-4" />}
          </button>
        )}
      </div>
      {q.type === 'tf' && attempt.points < 1 && (
        <div className={cx('text-sm', reading === EXPLANATION && READING)}>
          The statement is <b>{q.answer ? 'true' : 'false'}</b>.
        </div>
      )}
      {q.explanation && (
        <p dir="auto" className="whitespace-pre-line leading-relaxed">
          <Sentences text={q.explanation} mark={EXPLANATION + (q.type === 'tf' ? 1 : 0)} reading={reading} onRead={onRead} />
        </p>
      )}
      {q.topic && attempt.points < 1 && (
        <p className="flex items-center gap-2 text-sm font-semibold text-accent-ink">
          <BookOpen className="size-4 shrink-0" /> Review: <span dir="auto">{q.topic}</span>
        </p>
      )}
      {q.source && (
        <p className="text-xs text-muted">
          Source: <span dir="auto">{q.source}</span>
        </p>
      )}
    </div>
  )
}

/** The last step of a hint: the answer's first letter and length, e.g. `P _ _ _ _ _ _ (7 letters)`. */
function letterHint(answer: string) {
  const words = visible(answer).split(' ')
  const length = words.reduce((n, w) => n + [...w].length, 0)
  const shape = words.map((w) => [...w].map((c, i) => (i ? '_' : c)).join(' ')).join('   ')
  return `${shape} (${length} ${/^\d+$/.test(words.join('')) ? 'digits' : 'letters'})`
}
