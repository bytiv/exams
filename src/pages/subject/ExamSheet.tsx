// What to do with an exam, opened from the exam list: its lesson (start, continue or redo) and the exam itself
// (start, resume or redo), so getting back to either never means a detour through the other. Starting over resets
// the saved place first; the scores of earlier attempts stay.
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { BookOpen, Check, Headphones, ListChecks } from 'lucide-react'
import { Dialog, useUi } from '../../components/overlays.tsx'
import { Badge, Button } from '../../components/ui.tsx'
import { clearSession, examStatus, loadHistory, loadLesson, loadSession, saveLesson } from '../../lib/progress.ts'
import type { ExamSummary, SubjectSummary } from '../../lib/schema.ts'

export default function ExamSheet({ subject, exam, onClose }: { subject: SubjectSummary; exam: ExamSummary; onClose: () => void }) {
  const navigate = useNavigate()
  const { confirm } = useUi()
  const examUrl = `/s/${subject.slug}/${exam.id}`
  const lessonUrl = `${examUrl}/lesson`
  // `start` skips the exam's "read the lesson first?" screen: that choice is made here.
  const toExam = () => navigate(examUrl, { state: { start: true } })

  const lesson = exam.lesson ? loadLesson(subject.slug, exam.id) : null
  const pages = exam.lesson?.pages ?? 0
  const lessonState = !exam.lesson ? null : lesson?.doneAt ? 'done' : lesson && lesson.page > 0 ? 'partway' : 'new'

  const status = examStatus(subject.slug, exam.id, exam.questionCount)
  const scores = loadHistory(subject.slug, exam.id).map((h) => (h.total ? Math.round((h.points / h.total) * 100) : 0))
  const best = scores.length ? Math.max(...scores) : null
  const hasResults = !!loadSession(subject.slug, exam.id)?.finishedAt
  // The lesson is the next step until it's read, unless the exam is already under way.
  const lessonNext = (lessonState === 'new' || lessonState === 'partway') && status.state === 'new'

  const startExamOver = async () => {
    const ok = await confirm({ title: 'Start the exam over?', message: 'Your answers so far are discarded. Earlier scores stay.', confirmLabel: 'Start over' })
    if (!ok) return
    clearSession(subject.slug, exam.id)
    toExam()
  }

  return (
    <Dialog open title={exam.title} onClose={onClose}>
      <div className="space-y-3">
        {exam.lesson && (
          <Part
            icon={<BookOpen className="size-5" />}
            title="Lesson"
            detail={`${pages} page${pages === 1 ? '' : 's'}${exam.lesson.part && exam.lesson.parts ? ` · Part ${exam.lesson.part} of ${exam.lesson.parts}` : ''}`}
            audio={!!exam.audio?.lesson}
            status={
              lessonState === 'done' ? (
                <Badge tone="good">
                  <Check className="size-3" strokeWidth={3} /> Done
                </Badge>
              ) : lessonState === 'partway' ? (
                <Badge tone="accent">
                  Page {(lesson?.page ?? 0) + 1} of {pages}
                </Badge>
              ) : (
                <Badge>Not started</Badge>
              )
            }
          >
            <Button variant={lessonNext ? 'primary' : 'secondary'} className="flex-1" onClick={() => navigate(lessonUrl)}>
              {lessonState === 'done' ? 'Redo the lesson' : lessonState === 'partway' ? 'Continue' : 'Start the lesson'}
            </Button>
            {lessonState === 'partway' && (
              <Button
                variant="ghost"
                onClick={() => {
                  saveLesson(subject.slug, exam.id, { page: 0 })
                  navigate(lessonUrl)
                }}
              >
                Start over
              </Button>
            )}
          </Part>
        )}

        <Part
          icon={<ListChecks className="size-5" />}
          title="Exam"
          detail={`${exam.questionCount} questions`}
          audio={!!exam.audio?.questions}
          status={
            status.state === 'progress' ? (
              <Badge tone="accent">
                {status.answered} of {status.total} answered
              </Badge>
            ) : best !== null ? (
              <Badge tone={best >= 80 ? 'good' : best >= 60 ? 'warn' : 'bad'}>Best {best}%</Badge>
            ) : (
              <Badge>Not started</Badge>
            )
          }
        >
          <Button
            variant={lessonNext ? 'secondary' : 'primary'}
            className="flex-1"
            onClick={() => {
              if (status.state === 'done') clearSession(subject.slug, exam.id)
              toExam()
            }}
          >
            {status.state === 'progress' ? 'Resume' : status.state === 'done' ? 'Redo the exam' : 'Start the exam'}
          </Button>
          {status.state === 'progress' && (
            <Button variant="ghost" onClick={startExamOver}>
              Start over
            </Button>
          )}
          {status.state === 'done' && hasResults && (
            <Button variant="ghost" onClick={() => navigate(examUrl)}>
              See results
            </Button>
          )}
        </Part>
      </div>
    </Dialog>
  )
}

function Part({ icon, title, detail, audio, status, children }: { icon: ReactNode; title: string; detail: string; audio: boolean; status: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-3 rounded-3xl border border-line bg-surface p-4">
      <div className="flex items-center gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-ink">{icon}</div>
        <div className="min-w-0 flex-1">
          <div className="font-semibold">{title}</div>
          <div className="flex items-center gap-1 text-xs text-muted">
            {detail}
            {audio && <Headphones className="size-3" aria-label="with audio" />}
          </div>
        </div>
        {status}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}
