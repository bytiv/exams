import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { ArrowRightLeft, Ellipsis, Flag, Pencil, Trash2 } from 'lucide-react'
import { Menu, MenuItem, MenuLabel, useUi } from '../../components/overlays.tsx'
import { Badge, Button, Empty } from '../../components/ui.tsx'
import { useDelete } from '../../components/useDelete.ts'
import { api, isLocal } from '../../lib/api.ts'
import { TYPE_LABELS, formatDate } from '../../lib/format.ts'
import { examStatus, type ExamStatus } from '../../lib/progress.ts'
import type { ExamSummary, SubjectSummary } from '../../lib/schema.ts'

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
  const sorted = [...subject.exams].sort((a, b) => {
    switch (sort) {
      case 'oldest':
        return a.createdAt.localeCompare(b.createdAt)
      case 'name':
        return a.title.localeCompare(b.title)
      case 'score':
        return score(b) - score(a)
      case 'untaken':
        return Number(statuses[a.id].state === 'done') - Number(statuses[b.id].state === 'done') || b.createdAt.localeCompare(a.createdAt)
      default:
        return b.createdAt.localeCompare(a.createdAt)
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
                className={
                  'rounded-full px-3 py-1.5 text-sm font-medium transition ' +
                  (section === s ? 'bg-accent text-white' : 'bg-sunken text-muted hover:text-ink')
                }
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
          className="rounded-xl border border-line bg-surface px-3 py-2 text-sm"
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
          <div className="space-y-2">
            {g.exams.map((e) => (
              <ExamRow key={e.id} subject={subject} exam={e} status={statuses[e.id]} />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function ExamRow({ subject, exam, status }: { subject: SubjectSummary; exam: ExamSummary; status: ExamStatus }) {
  const { prompt, toast } = useUi()
  const remove = useDelete()
  const fail = (e: Error) => toast(e.message, { tone: 'error' })
  const extraTypes = exam.types.filter((t) => t !== 'mcq')

  return (
    <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface pe-2 transition hover:border-accent/40 hover:shadow-md">
      <Link to={`/s/${subject.slug}/${exam.id}`} className="flex min-w-0 flex-1 items-center gap-4 p-4">
        <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-sunken text-xl">{exam.icon ?? '📝'}</div>
        <div className="min-w-0 flex-1">
          <div dir="auto" className="truncate text-left font-medium">
            {exam.title}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <span>{exam.questionCount} questions</span>
            <span>·</span>
            <span title={new Date(exam.createdAt).toLocaleString()}>{formatDate(exam.createdAt)}</span>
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
      </Link>
      {isLocal && (
        <Menu trigger={<Ellipsis className="size-4" />}>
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
          <MenuItem
            danger
            onClick={() =>
              remove({ title: `Delete “${exam.title}”?`, run: () => api.deleteExam(subject.slug, exam.id) })
            }
          >
            <Trash2 className="size-4" /> Delete
          </MenuItem>
        </Menu>
      )}
    </div>
  )
}

function StatusBadge({ status }: { status: ExamStatus }) {
  if (status.state === 'new') return <Badge>New</Badge>
  if (status.state === 'progress')
    return (
      <Badge tone="accent">
        In progress · {status.answered}/{status.total}
      </Badge>
    )
  const tone = status.best >= 80 ? 'good' : status.best >= 60 ? 'warn' : 'bad'
  return <Badge tone={tone}>Best {status.best}%</Badge>
}
