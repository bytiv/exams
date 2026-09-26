import { Fragment, useEffect, useState } from 'react'
import { BookOpen, CircleCheck, CircleX, Info } from 'lucide-react'
import { Badge, Button, cx, inputClass } from '../../components/ui.tsx'
import { BLANK } from '../../lib/checks.ts'
import { gradeFill } from '../../lib/grading.ts'
import type { Attempt } from '../../lib/progress.ts'
import type { Fill, Mcq, Question, Tf, Written } from '../../lib/schema.ts'

type Props = {
  question: Question
  attempt: Attempt | null
  optionOrder?: number[]
  reviewing: boolean
  onAnswer: (a: Attempt) => void
  onOverride: () => void
}

const LETTERS = 'ABCDEF'

const typingInField = () => {
  const el = document.activeElement
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || !!document.querySelector('dialog[open]')
}

/** Renders one question; `dir="auto"` blocks let Arabic content flow right-to-left inside the English UI. */
export default function QuestionCard(props: Props) {
  const { question: q, attempt, reviewing } = props
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {q.category && (
          <Badge tone="accent">
            <span dir="auto">{q.category}</span>
          </Badge>
        )}
        {q.difficulty && <Badge className="capitalize">{q.difficulty}</Badge>}
        {reviewing && <Badge tone="warn">Second try — doesn't change your score</Badge>}
      </div>

      {q.type !== 'fill' && (
        <p dir="auto" className="whitespace-pre-line text-lg font-medium leading-relaxed sm:text-xl">
          {q.question}
        </p>
      )}

      {q.type === 'mcq' && <McqBody {...props} question={q} />}
      {q.type === 'tf' && <TfBody {...props} question={q} />}
      {q.type === 'fill' && <FillBody {...props} question={q} />}
      {q.type === 'written' && <WrittenBody {...props} question={q} />}

      {attempt && <Feedback question={q} attempt={attempt} />}
    </div>
  )
}

function optionClass(state: 'idle' | 'correct' | 'wrong' | 'dim') {
  return cx(
    'flex w-full items-center gap-3 rounded-xl border-2 p-3.5 text-start transition sm:p-4',
    state === 'idle' && 'border-line bg-surface hover:border-accent hover:bg-accent-soft',
    state === 'correct' && 'border-good bg-good-soft',
    state === 'wrong' && 'border-bad bg-bad-soft',
    state === 'dim' && 'border-line bg-surface opacity-55',
  )
}

function McqBody({ question: q, attempt, optionOrder, onAnswer }: Props & { question: Mcq }) {
  const order = optionOrder ?? q.options.map((_, i) => i)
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
        const state = !attempt ? 'idle' : original === q.correctAnswer ? 'correct' : original === chosen ? 'wrong' : 'dim'
        return (
          <button key={original} disabled={!!attempt} onClick={() => choose(original)} className={optionClass(state)}>
            <span
              className={cx(
                'grid size-8 shrink-0 place-items-center rounded-lg text-sm font-semibold',
                state === 'correct' ? 'bg-good text-white' : state === 'wrong' ? 'bg-bad text-white' : 'bg-sunken text-muted',
              )}
            >
              {LETTERS[pos]}
            </span>
            <span dir="auto" className="flex-1 leading-relaxed">
              {q.options[original]}
            </span>
            {state === 'correct' && <CircleCheck className="size-5 shrink-0 text-good" />}
            {state === 'wrong' && <CircleX className="size-5 shrink-0 text-bad" />}
          </button>
        )
      })}
    </div>
  )
}

function TfBody({ question: q, attempt, onAnswer }: Props & { question: Tf }) {
  const choose = (value: boolean) =>
    !attempt && onAnswer({ points: value === q.answer ? 1 : 0, response: { type: 'tf', value } })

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
        const state = !attempt ? 'idle' : value === q.answer ? 'correct' : value === chosen ? 'wrong' : 'dim'
        return (
          <button key={String(value)} disabled={!!attempt} onClick={() => choose(value)} className={cx(optionClass(state), 'justify-center py-5 text-lg font-semibold')}>
            {value ? 'True' : 'False'}
          </button>
        )
      })}
    </div>
  )
}

function FillBody({ question: q, attempt, onAnswer, onOverride }: Props & { question: Fill }) {
  const parts = q.question.split(BLANK)
  const [values, setValues] = useState<string[]>(() =>
    attempt?.response.type === 'fill' ? attempt.response.values : q.answers.map(() => ''),
  )
  const graded = attempt ? gradeFill(values, q.answers) : null

  const check = () => {
    if (attempt || values.every((v) => !v.trim())) return
    onAnswer({ points: gradeFill(values, q.answers).points, response: { type: 'fill', values } })
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        check()
      }}
    >
      <p dir="auto" className="whitespace-pre-line text-lg font-medium leading-[2.4] sm:text-xl">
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
                  'mx-1 inline-block w-40 rounded-lg border-2 bg-surface px-2 py-0.5 align-middle text-base outline-none sm:w-48',
                  !graded && 'border-line focus:border-accent',
                  graded && (graded.blanks[i].points === 1 ? 'border-good' : graded.blanks[i].points > 0 ? 'border-warn' : 'border-bad'),
                )}
              />
            )}
          </Fragment>
        ))}
      </p>
      {!attempt && (
        <Button type="submit" variant="primary" disabled={values.every((v) => !v.trim())}>
          Check
        </Button>
      )}
      {graded && (
        <div className="space-y-2">
          {graded.blanks.map((b, i) => {
            const accepted = Array.isArray(q.answers[i]) ? (q.answers[i] as string[]) : [q.answers[i] as string]
            const color = b.points === 1 ? 'text-good' : b.points > 0 ? 'text-warn' : 'text-bad'
            return (
              <div key={i} className="rounded-xl border border-line bg-surface p-3 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {graded.blanks.length > 1 && <span className="font-semibold text-muted">{i + 1}.</span>}
                  <span>
                    Your answer:{' '}
                    <b dir="auto" className={color}>
                      {values[i]?.trim() || '—'}
                    </b>
                  </span>
                  <span>
                    Correct: <b dir="auto">{accepted[0]}</b>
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
              I was right — count it as correct
            </Button>
          )}
        </div>
      )}
    </form>
  )
}

function WrittenBody({ question: q, attempt, onAnswer }: Props & { question: Written }) {
  const [text, setText] = useState(attempt?.response.type === 'written' ? attempt.response.text : '')
  const [shown, setShown] = useState(!!attempt)
  const grade = (points: number) => onAnswer({ points, response: { type: 'written', text } })

  return (
    <div className="space-y-4">
      <textarea
        dir="auto"
        rows={5}
        className={inputClass}
        value={text}
        disabled={!!attempt}
        placeholder="Write your answer here (optional)…"
        onChange={(e) => setText(e.target.value)}
      />
      {!shown ? (
        <Button variant="primary" onClick={() => setShown(true)}>
          Show model answer
        </Button>
      ) : (
        <div className="space-y-3 rounded-2xl border border-line bg-sunken p-5">
          <div className="font-semibold">Model answer</div>
          <div dir="auto" className="whitespace-pre-line leading-relaxed">
            {q.modelAnswer}
          </div>
          {q.keyPoints?.length ? (
            <>
              <div className="pt-1 font-semibold">Key points</div>
              <ul dir="auto" className="list-disc space-y-1 ps-5">
                {q.keyPoints.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </>
          ) : null}
          {!attempt && (
            <div className="space-y-2 border-t border-line pt-3">
              <div className="text-sm font-medium">How did you do?</div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => grade(1)}>✅ Got it</Button>
                <Button onClick={() => grade(0.5)}>🟡 Partly</Button>
                <Button onClick={() => grade(0)}>❌ Missed it</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function Feedback({ question: q, attempt }: { question: Question; attempt: Attempt }) {
  // Self-graded written answers already show everything unless there's an explanation or source.
  if (q.type === 'written' && !q.explanation && !q.topic && !q.source) return null
  const tone = attempt.points >= 1 ? 'good' : attempt.points > 0 ? 'warn' : 'bad'
  return (
    <div
      className={cx(
        'space-y-3 rounded-2xl border p-5',
        tone === 'good' && 'border-good/30 bg-good-soft',
        tone === 'warn' && 'border-warn/30 bg-warn-soft',
        tone === 'bad' && 'border-bad/30 bg-bad-soft',
      )}
    >
      <div className={cx('font-semibold', tone === 'good' ? 'text-good' : tone === 'warn' ? 'text-warn' : 'text-bad')}>
        {tone === 'good' ? 'Correct!' : tone === 'warn' ? 'Partly correct' : 'Not quite'}
      </div>
      {q.type === 'tf' && attempt.points < 1 && (
        <div className="text-sm">
          The statement is <b>{q.answer ? 'true' : 'false'}</b>.
        </div>
      )}
      {q.explanation && (
        <p dir="auto" className="whitespace-pre-line leading-relaxed">
          {q.explanation}
        </p>
      )}
      {q.topic && (
        <p className="flex items-center gap-2 text-sm font-medium text-accent-ink">
          <BookOpen className="size-4 shrink-0" /> Review: <span dir="auto">{q.topic}</span>
        </p>
      )}
      {q.source && (
        <p className="text-xs text-muted">
          Source: <span dir="auto">{q.source}</span>
        </p>
      )}
      {q.answerBy === 'claude' && (
        <p className="flex items-center gap-1.5 text-xs text-warn">
          <Info className="size-3.5 shrink-0" /> This answer was worked out by Claude — it wasn't on the paper.
        </p>
      )}
    </div>
  )
}
