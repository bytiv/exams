import { useState, type CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router'
import { ArrowRight, Flame, Plus } from 'lucide-react'
import { Dialog, useUi } from '../components/overlays.tsx'
import { Button, Empty, Field, Ring, Segmented, Spinner, cx, inputClass } from '../components/ui.tsx'
import { api, isLocal } from '../lib/api.ts'
import { useCatalog } from '../lib/data.tsx'
import { COLORS, accentOf } from '../lib/format.ts'
import { examStatus, lastActive, loadLesson, loadSession, studyStats } from '../lib/progress.ts'
import type { Catalog, Lang, SubjectSummary } from '../lib/schema.ts'
import { slugify } from '../lib/text.ts'

export default function Home() {
  const { catalog } = useCatalog()
  const [creating, setCreating] = useState(false)
  if (!catalog) return <Spinner className="mx-auto mt-20 size-6 text-muted" />

  const resume = findResume(catalog)
  const { today, streak } = studyStats()
  const headline = today.answers || today.lessons ? 'Nice work today' : streak ? 'Keep your streak going' : 'What shall we learn?'

  return (
    <div className="space-y-7">
      <header className="flex animate-rise flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-muted">{greeting()}</p>
          <h1 className="text-[2rem] font-bold leading-tight tracking-tight">{headline}</h1>
        </div>
        {isLocal && (
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus className="size-4" /> New subject
          </Button>
        )}
      </header>

      <WeekCard />

      {resume && (
        <Link
          to={resume.to}
          className="accent-scope group relative flex animate-rise items-center gap-4 overflow-hidden rounded-3xl bg-accent p-5 text-white shadow-glow transition hover:-translate-y-0.5 active:scale-[0.99] [animation-delay:100ms] sm:p-6"
          style={{ '--accent': resume.accent } as CSSProperties}
        >
          <span aria-hidden className="absolute -end-10 -top-16 size-48 rounded-full bg-white/12" />
          <span aria-hidden className="absolute -bottom-20 end-16 size-40 rounded-full bg-white/8" />
          <Ring value={resume.percent} size={58} stroke={6} color="#fff" className="[&_circle:first-child]:stroke-white/25">
            <span className="text-2xl">{resume.icon}</span>
          </Ring>
          <div className="relative min-w-0 flex-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-white/80">{resume.label}</div>
            <div dir="auto" className="truncate text-left text-lg font-bold">
              {resume.title}
            </div>
            <div className="text-sm text-white/80">
              {resume.subjectName} · {resume.detail}
            </div>
          </div>
          <span className="relative grid size-11 shrink-0 place-items-center rounded-full bg-white text-accent transition group-hover:translate-x-1">
            <ArrowRight className="size-5" />
          </span>
        </Link>
      )}

      {catalog.subjects.length === 0 ? (
        <Empty icon="📚" title="No subjects yet">
          {isLocal ? 'Create a subject, add your material, and generate exams from it.' : 'Nothing published yet.'}
        </Empty>
      ) : (
        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">Subjects</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {catalog.subjects.map((s, i) => (
              <SubjectCard key={s.slug} subject={s} index={i} />
            ))}
          </div>
        </section>
      )}

      {creating && <NewSubjectDialog count={catalog.subjects.length} onClose={() => setCreating(false)} />}
    </div>
  )
}

function greeting() {
  const h = new Date().getHours()
  return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

/** This week at a glance: the streak, a dot per day (a rest day doesn't break it), and today's numbers. */
function WeekCard() {
  const { today, streak, week } = studyStats()
  return (
    <div className="animate-rise space-y-4 rounded-3xl border border-line bg-surface p-5 shadow-soft [animation-delay:60ms]">
      <div className="flex items-center gap-3">
        <span
          className={cx(
            'grid size-12 shrink-0 place-items-center rounded-2xl',
            streak ? 'bg-[color-mix(in_oklab,var(--flame)_14%,var(--surface))] text-flame' : 'bg-sunken text-muted',
          )}
        >
          <Flame className={cx('size-7', streak > 0 && 'animate-flicker fill-flame/25')} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-lg font-bold leading-tight">
            {streak ? `${streak}-day streak` : 'Start a streak today'}
          </div>
          <div className="text-sm text-muted">
            {today.answers || today.lessons
              ? [
                  today.answers && `${today.answers} answered today`,
                  today.correct && `${today.correct} right`,
                  today.lessons && `${today.lessons} lesson${today.lessons === 1 ? '' : 's'}`,
                ]
                  .filter(Boolean)
                  .join(' · ')
              : streak
                ? 'Answer one question to keep it going.'
                : 'One lesson or a few questions is enough.'}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {week.map((d, i) => (
          <div key={i} className="flex flex-col items-center gap-1.5">
            <span
              title={d.state === 'rest' ? 'Rest day: your streak is safe' : undefined}
              className={cx(
                'grid size-9 place-items-center rounded-full text-sm transition',
                d.state === 'studied' && 'bg-flame text-white shadow-[0_6px_14px_-6px_var(--flame)]',
                d.state === 'today' && 'border-2 border-dashed border-flame/60 text-flame',
                d.state === 'rest' && 'bg-sunken text-muted',
                d.state === 'missed' && 'bg-sunken/60',
                d.state === 'future' && 'border border-line',
              )}
            >
              {d.state === 'studied' ? <Flame className="size-4 fill-white/30" /> : d.state === 'rest' ? '💤' : null}
            </span>
            <span className={cx('text-[11px] font-semibold', d.state === 'today' ? 'text-flame' : 'text-muted')}>{d.label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Mastery = average best score over all the subject's exams (untaken ones count as 0). */
function SubjectCard({ subject: s, index }: { subject: SubjectSummary; index: number }) {
  const statuses = s.exams.map((e) => examStatus(s.slug, e.id, e.questionCount))
  const taken = statuses.filter((st) => st.state === 'done').length
  const mastery = s.exams.length ? Math.round(statuses.reduce((sum, st) => sum + (st.state === 'done' ? st.best : 0), 0) / s.exams.length) : 0
  const lessons = s.exams.filter((e) => e.lesson).length
  const accent = accentOf(s.color)
  return (
    <Link
      to={`/s/${s.slug}`}
      className="accent-scope group flex animate-rise items-center gap-4 rounded-3xl border border-line bg-surface p-4 shadow-soft transition duration-300 ease-out-expo hover:-translate-y-1 hover:border-accent/40 hover:shadow-lift active:scale-[0.985] sm:p-5"
      style={{ '--accent': accent, animationDelay: `${120 + index * 45}ms` } as CSSProperties}
    >
      <div
        className="grid size-14 shrink-0 place-items-center rounded-2xl text-[1.7rem] shadow-[inset_0_1px_0_rgb(255_255_255/0.35)] transition duration-300 ease-spring group-hover:-rotate-6 group-hover:scale-110"
        style={{ background: `linear-gradient(140deg, color-mix(in oklab, ${accent} 55%, white), ${accent})` }}
      >
        {s.icon ?? '📘'}
      </div>
      <div className="min-w-0 flex-1">
        <h3 dir="auto" className="truncate text-left text-[1.05rem] font-semibold">
          {s.name}
        </h3>
        <p className="text-sm text-muted">
          {s.exams.length ? (
            <>
              {s.exams.length} exam{s.exams.length === 1 ? '' : 's'}
              {lessons > 0 && <> · {lessons} with lessons</>}
              {taken > 0 && <> · {taken} taken</>}
            </>
          ) : (
            'No exams yet'
          )}
        </p>
      </div>
      {s.exams.length > 0 && (
        <Ring value={mastery} size={46} stroke={5}>
          <span className="text-[11px] font-bold tabular-nums text-accent-ink">{mastery}%</span>
        </Ring>
      )}
    </Link>
  )
}

function findResume(catalog: Catalog) {
  const last = lastActive()
  if (!last) return null
  const subject = catalog.subjects.find((s) => s.slug === last.subject)
  const exam = subject?.exams.find((e) => e.id === last.exam)
  if (!subject || !exam) return null
  const base = { title: exam.title, icon: exam.icon ?? subject.icon ?? '📝', subjectName: subject.name, accent: accentOf(subject.color) }
  const session = loadSession(last.subject, last.exam)
  if (session && !session.finishedAt) {
    const answered = Object.keys(session.results).length
    return { ...base, to: `/s/${last.subject}/${last.exam}`, label: 'Continue the exam', detail: `${answered} of ${exam.questionCount} answered`, percent: (answered / exam.questionCount) * 100 }
  }
  const lesson = loadLesson(last.subject, last.exam)
  if (exam.lesson && lesson && !lesson.doneAt)
    return {
      ...base,
      to: `/s/${last.subject}/${last.exam}/lesson`,
      label: 'Continue the lesson',
      detail: `page ${lesson.page + 1} of ${exam.lesson.pages}`,
      percent: ((lesson.page + 1) / exam.lesson.pages) * 100,
    }
  return null
}

const ICONS = ['📘', '📖', '🧪', '🧮', '🌍', '🗣️', '📜', '🎭', '🧠', '💻', '⚖️', '🎨']

export function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {Object.entries(COLORS).map(([name, hex]) => (
        <button
          key={name}
          type="button"
          onClick={() => onChange(name)}
          className={cx('size-8 rounded-full ring-offset-2 ring-offset-surface', value === name && 'ring-2 ring-ink')}
          style={{ background: hex }}
          aria-label={name}
        />
      ))}
    </div>
  )
}

export function IconPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {ICONS.map((icon) => (
        <button
          key={icon}
          type="button"
          onClick={() => onChange(icon)}
          className={cx('grid size-9 place-items-center rounded-lg text-lg hover:bg-sunken', value === icon && 'bg-accent-soft ring-1 ring-accent')}
        >
          {icon}
        </button>
      ))}
      <input
        className={cx(inputClass, 'w-16 text-center text-lg')}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Custom emoji"
      />
    </div>
  )
}

function NewSubjectDialog({ count, onClose }: { count: number; onClose: () => void }) {
  const navigate = useNavigate()
  const { toast } = useUi()
  const [name, setName] = useState('')
  const [lang, setLang] = useState<Lang>('en')
  const [folder, setFolder] = useState('')
  const [saving, setSaving] = useState(false)
  // The folder name comes from the name; only ask for it when the name has no English letters.
  const auto = slugify(name)
  const slug = auto || slugify(folder)

  const submit = async () => {
    setSaving(true)
    try {
      const colors = Object.keys(COLORS)
      const res = await api.createSubject({
        name: name.trim(),
        slug,
        lang,
        icon: lang === 'ar' ? '📖' : '📘',
        color: colors[count % colors.length],
        sections: ['Regular', 'Midterm', 'Final'],
      })
      onClose()
      navigate(`/s/${res.slug}`)
    } catch (e) {
      toast((e as Error).message, { tone: 'error' })
      setSaving(false)
    }
  }

  return (
    <Dialog open title="New subject" onClose={onClose}>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <Field label="Name">
          <input autoFocus dir="auto" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Phonetics" />
        </Field>
        {name.trim() && !auto && (
          <Field label="Folder name (English letters)" hint="Used for the folder on your PC and in links.">
            <input className={inputClass} value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="e.g. arabic" />
          </Field>
        )}
        <Field label="Exams are mostly in">
          <div>
            <Segmented value={lang} onChange={setLang} options={[{ value: 'en', label: 'English' }, { value: 'ar', label: 'Arabic' }, { value: 'fr', label: 'French' }]} />
          </div>
        </Field>
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={!name.trim() || !slug || saving}>
          {saving && <Spinner />} Create
        </Button>
      </form>
    </Dialog>
  )
}
