import { useMemo, useState, type CSSProperties } from 'react'
import { ArrowRightLeft, BookOpen, Check, Ellipsis, Flag, Headphones, Pencil, Play, Sparkles, Trash2 } from 'lucide-react'
import { Menu, MenuItem, MenuLabel, useUi } from '../../components/overlays.tsx'
import { Badge, Button, Empty, Ring, cx } from '../../components/ui.tsx'
import { useDelete } from '../../components/useDelete.ts'
import { api, isLocal } from '../../lib/api.ts'
import { TYPE_LABELS, formatDate } from '../../lib/format.ts'
import { examStatus, loadLesson, type ExamStatus } from '../../lib/progress.ts'
import type { ExamSummary, SubjectSummary } from '../../lib/schema.ts'
import EditSheet from './EditSheet.tsx'
import ExamSheet from './ExamSheet.tsx'

type Sort = 'newest' | 'oldest' | 'name' | 'score' | 'untaken'
const SORTS: { value: Sort; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'name', label: 'Name' },
  { value: 'score', label: 'Best score' },
  { value: 'untaken', label: 'Not taken first' },
]

function readSort(): Sort {
  try {
    return (localStorage.getItem('exams:sort') as Sort) || 'newest'
  } catch {
    return 'newest'
  }
}

export default function ExamsTab({ subject, onNewExam }: { subject: SubjectSummary; onNewExam: () => void }) {
  const [section, setSection] = useState('all')
  const [sort, setSort] = useState<Sort>(readSort)

  const statuses = useMemo(
    () => Object.fromEntries(subject.exams.map((e) => [e.id, examStatus(subject.slug, e.id, e.questionCount)])),
    [subject],
  )

  if (!subject.exams.length)
    return (
      <Empty icon="📝" title="No exams yet">
        {isLocal ? (
          <div className="space-y-4">
            <p>Drop in your material and Claude Code turns it into exams.</p>
            <Button variant="primary" onClick={onNewExam}>
              New exam
            </Button>
          </div>
        ) : (
          'Nothing published for this subject yet.'
        )}
      </Empty>
    )

  const score = (e: ExamSummary) => {
    const s = statuses[e.id]
    return s.state === 'done' ? s.best : -1
  }
  // The parts of a lesson series keep their reading order whatever the date sort says.
  const series = (a: ExamSummary, b: ExamSummary) => (a.request && a.request === b.request ? (a.lesson?.part ?? 0) - (b.lesson?.part ?? 0) : 0)
  const sorted = [...subject.exams].sort((a, b) => {
    switch (sort) {
      case 'oldest':
        return series(a, b) || a.createdAt.localeCompare(b.createdAt)
      case 'name':
        return a.title.localeCompare(b.title)
      case 'score':
        return score(b) - score(a)
      case 'untaken':
        return Number(statuses[a.id].state === 'done') - Number(statuses[b.id].state === 'done') || b.createdAt.localeCompare(a.createdAt)
      default:
        return series(a, b) || b.createdAt.localeCompare(a.createdAt)
    }
  })

  const other = [...new Set(subject.exams.map((e) => e.section))].filter((s) => !subject.sections.includes(s))
  const groups = [...subject.sections, ...other]
    .map((name) => ({ name: subject.sections.includes(name) ? name : `${name} (other)`, key: name, exams: sorted.filter((e) => e.section === name) }))
    .filter((g) => g.exams.length && (section === 'all' || section === g.key))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {['all', ...subject.sections, ...other].map((s) => {
            const count = s === 'all' ? subject.exams.length : subject.exams.filter((e) => e.section === s).length
            return (
              <button
                key={s}
                onClick={() => setSection(s)}
                className={cx(
                  'rounded-full px-3.5 py-1.5 text-sm font-medium transition active:scale-95',
                  section === s ? 'bg-ink text-bg' : 'bg-surface text-muted shadow-soft hover:text-ink',
                )}
              >
                {s === 'all' ? 'All' : s} <span className="opacity-70">{count}</span>
              </button>
            )
          })}
        </div>
        <select
          value={sort}
          onChange={(e) => {
            const v = e.target.value as Sort
            setSort(v)
            try {
              localStorage.setItem('exams:sort', v)
            } catch {
              // ignore
            }
          }}
          className="rounded-2xl border border-line bg-surface px-3.5 py-2 text-sm font-medium shadow-soft"
          aria-label="Sort exams"
        >
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {groups.length === 0 && <p className="text-sm text-muted">No exams in this section yet.</p>}

      {groups.map((g) => (
        <section key={g.key} className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            {g.name} · {g.exams.length}
          </h2>
          <div className="space-y-2.5">
            {g.exams.map((e, i) => (
              <ExamRow key={e.id} subject={subject} exam={e} status={statuses[e.id]} index={i} />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function ExamRow({ subject, exam, status, index }: { subject: SubjectSummary; exam: ExamSummary; status: ExamStatus; index: number }) {
  const { prompt, toast } = useUi()
  const remove = useDelete()
  const fail = (e: Error) => toast(e.message, { tone: 'error' })
  const extraTypes = exam.types.filter((t) => t !== 'mcq')
  const lessonDone = !!exam.lesson && !!loadLesson(subject.slug, exam.id)?.doneAt
  const [editing, setEditing] = useState(false)
  // Tapping the exam asks what to do: the lesson (start, continue, redo) or the exam (start, resume, redo).
  const [choosing, setChoosing] = useState(false)

  return (
    <div
      className="group flex animate-rise items-center gap-2 rounded-3xl border border-line bg-surface pe-2 shadow-soft transition duration-300 ease-out-expo hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lift"
      style={{ animationDelay: `${Math.min(index, 12) * 35}ms` } as CSSProperties}
    >
      <button type="button" onClick={() => setChoosing(true)} className="flex min-w-0 flex-1 items-center gap-3.5 p-3.5 text-start active:scale-[0.99] sm:gap-4 sm:p-4">
        <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-[1.4rem] transition duration-300 ease-spring group-hover:scale-110">
          {exam.icon ?? '📝'}
        </div>
        <div className="min-w-0 flex-1">
          <div dir="auto" className="truncate text-left font-semibold">
            {exam.title}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1">
              {exam.questionCount} questions
              {!!exam.audio?.questions && <Headphones className="size-3" aria-label="read aloud" />}
            </span>
            <span aria-hidden>·</span>
            <span title={new Date(exam.createdAt).toLocaleString()}>{formatDate(exam.createdAt)}</span>
            {exam.lesson && (
              <Badge tone={lessonDone ? 'good' : 'accent'}>
                {lessonDone ? <Check className="size-3" strokeWidth={3} /> : <BookOpen className="size-3" />}
                Lesson{exam.lesson.part && exam.lesson.parts ? ` · Part ${exam.lesson.part}/${exam.lesson.parts}` : ''}
                {!!exam.audio?.lesson && <Headphones className="size-3" aria-label="with audio" />}
              </Badge>
            )}
            {exam.kind === 'copied' && <Badge>Copied exam</Badge>}
            {extraTypes.map((t) => (
              <Badge key={t}>{TYPE_LABELS[t]}</Badge>
            ))}
            {isLocal && exam.flagged > 0 && (
              <Badge tone="warn">
                <Flag className="size-3" /> {exam.flagged} flagged
              </Badge>
            )}
          </div>
        </div>
        <StatusBadge status={status} />
      </button>
      {isLocal && (
        <Menu trigger={<Ellipsis className="size-4" />}>
          <MenuItem onClick={() => setEditing(true)}>
            <Sparkles className="size-4 text-accent" /> Edit with Claude…
          </MenuItem>
          <div className="my-1 border-t border-line" />
          <MenuLabel>
            <span className="inline-flex items-center gap-1.5">
              <ArrowRightLeft className="size-3" /> Move to
            </span>
          </MenuLabel>
          {subject.sections
            .filter((s) => s !== exam.section)
            .map((s) => (
              <MenuItem key={s} onClick={() => api.updateExam(subject.slug, exam.id, { section: s }).then(() => toast(`Moved to ${s}`), fail)}>
                {s}
              </MenuItem>
            ))}
          <div className="my-1 border-t border-line" />
          <MenuItem
            onClick={async () => {
              const title = await prompt({ title: 'Rename exam', initial: exam.title })
              if (title?.trim()) api.updateExam(subject.slug, exam.id, { title }).catch(fail)
            }}
          >
            <Pencil className="size-4" /> Rename
          </MenuItem>
          <MenuItem danger onClick={() => remove({ title: `Delete “${exam.title}”?`, run: () => api.deleteExam(subject.slug, exam.id) })}>
            <Trash2 className="size-4" /> Delete
          </MenuItem>
        </Menu>
      )}
      {editing && <EditSheet subject={subject} exam={exam} onClose={() => setEditing(false)} />}
      {choosing && <ExamSheet subject={subject} exam={exam} onClose={() => setChoosing(false)} />}
    </div>
  )
}

function StatusBadge({ status }: { status: ExamStatus }) {
  if (status.state === 'new')
    return (
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-white shadow-glow transition group-hover:scale-110" title="Not taken yet">
        <Play className="ms-0.5 size-4 fill-current" />
      </span>
    )
  if (status.state === 'progress')
    return (
      <Ring value={(status.answered / status.total) * 100} size={44} stroke={4.5} color="var(--accent)">
        <span className="text-[10px] font-bold tabular-nums text-accent-ink">
          {status.answered}/{status.total}
        </span>
      </Ring>
    )
  const color = status.best >= 80 ? 'var(--good)' : status.best >= 60 ? 'var(--warn)' : 'var(--bad)'
  return (
    <Ring value={status.best} size={44} stroke={4.5} color={color}>
      <span className="text-[11px] font-bold tabular-nums" style={{ color }} title={`Best ${status.best}% · last ${status.last}% · ${status.attempts} attempt(s)`}>
        {status.best}%
      </span>
    </Ring>
  )
}
