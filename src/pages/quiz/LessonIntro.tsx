// Shown when you open an exam that has a lesson and haven't started it: read first, or skip.
import { Link } from 'react-router'
import { ArrowRight, BookOpen, BookOpenCheck, Clock, Headphones, ListChecks, RotateCcw } from 'lucide-react'
import { Button, buttonClass, cx } from '../../components/ui.tsx'
import { loadLesson } from '../../lib/progress.ts'
import Steps from './Steps.tsx'
import type { Exam, SubjectSummary } from '../../lib/schema.ts'

const minutesToRead = (exam: Exam) => {
  const words = exam.lesson?.pages.reduce((n, p) => n + p.body.split(/\s+/).length + (p.check ? 25 : 0), 0) ?? 0
  return Math.max(1, Math.round(words / 180))
}

export default function LessonIntro({ exam, subject, examId, onSkip }: { exam: Exam; subject?: SubjectSummary; examId: string; onSkip: () => void }) {
  const lesson = exam.lesson!
  const progress = subject ? loadLesson(subject.slug, examId) : null
  const done = !!progress?.doneAt
  const reading = !done && !!progress && progress.page > 0
  const lessonUrl = `/s/${subject?.slug}/${examId}/lesson`
  // In a series, point back to the part before this one.
  const previous =
    lesson.part && lesson.part > 1 && exam.request
      ? subject?.exams.find((e) => e.request === exam.request && e.lesson?.part === lesson.part! - 1)
      : undefined

  return (
    <div className="animate-rise overflow-hidden rounded-[28px] border border-line bg-surface shadow-soft">
      <div className="relative bg-[radial-gradient(120%_90%_at_50%_0%,var(--accent-soft),transparent_70%)] px-6 pb-8 pt-8 text-center sm:px-10">
        <Steps lessonDone={done} />
        <div className="h-7" />
        <div className="animate-pop mx-auto grid size-20 place-items-center rounded-[26px] bg-accent text-white shadow-glow">
          {done ? <BookOpenCheck className="size-10" strokeWidth={1.75} /> : <BookOpen className="size-10" strokeWidth={1.75} />}
        </div>
        <p className="mt-6 text-xs font-semibold uppercase tracking-wider text-accent-ink">
          {done ? 'Lesson done' : 'Lesson first'}
          {lesson.part && lesson.parts && ` · Part ${lesson.part} of ${lesson.parts}`}
        </p>
        <h1 dir="auto" className="mx-auto mt-2 max-w-md text-balance text-2xl font-bold leading-tight tracking-tight sm:text-[1.75rem]">
          {exam.title}
        </h1>
        <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm text-muted">
          <span className="flex items-center gap-1.5">
            <BookOpen className="size-4" /> {lesson.pages.length} page{lesson.pages.length === 1 ? '' : 's'}
          </span>
          <span className="flex items-center gap-1.5">
            <Clock className="size-4" /> about {minutesToRead(exam)} min
          </span>
          {exam.audio?.pages.some(Boolean) && (
            <span className="flex items-center gap-1.5">
              <Headphones className="size-4" /> listen along
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <ListChecks className="size-4" /> then {exam.questions.length} questions
          </span>
        </div>
        {previous && (
          <p className="mt-4 text-sm">
            <span className="text-muted">Builds on </span>
            <Link to={`/s/${subject?.slug}/${previous.id}`} dir="auto" className="font-semibold text-accent-ink underline-offset-2 hover:underline">
              Part {lesson.part! - 1}: {previous.title}
            </Link>
          </p>
        )}
      </div>

      <div className="mx-auto flex max-w-sm flex-col gap-2.5 px-6 pb-8 sm:px-0">
        {done ? (
          <>
            <Button variant="primary" size="lg" onClick={onSkip}>
              Start the exam <ArrowRight className="size-5" />
            </Button>
            <Link to={lessonUrl} className={buttonClass('ghost', 'md')}>
              <RotateCcw className="size-4" /> Read the lesson again
            </Link>
          </>
        ) : (
          <>
            <Link to={lessonUrl} className={buttonClass('primary', 'lg')}>
              {reading ? `Continue the lesson · page ${progress!.page + 1} of ${lesson.pages.length}` : 'Start the lesson'} <ArrowRight className="size-5" />
            </Link>
            <Button variant="ghost" onClick={onSkip} className={cx('text-muted')}>
              Skip to the exam
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
