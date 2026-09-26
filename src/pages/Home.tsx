import { useState, type CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router'
import { ArrowRight, Plus } from 'lucide-react'
import { Dialog, useUi } from '../components/overlays.tsx'
import { Button, Empty, Field, ProgressBar, Segmented, Spinner, cx, inputClass } from '../components/ui.tsx'
import { api, isLocal } from '../lib/api.ts'
import { useCatalog } from '../lib/data.tsx'
import { COLORS, accentOf } from '../lib/format.ts'
import { examStatus, lastActive, loadSession } from '../lib/progress.ts'
import type { Catalog, Lang } from '../lib/schema.ts'
import { slugify } from '../lib/text.ts'

export default function Home() {
  const { catalog } = useCatalog()
  const [creating, setCreating] = useState(false)
  if (!catalog) return <Spinner className="mx-auto mt-20 size-6 text-muted" />

  const resume = findResume(catalog)

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Subjects</h1>
          <p className="text-sm text-muted">Pick a subject to see its exams.</p>
        </div>
        {isLocal && (
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus className="size-4" /> New subject
          </Button>
        )}
      </div>

      {resume && (
        <Link
          to={`/s/${resume.subject}/${resume.exam}`}
          className="accent-scope flex items-center gap-4 rounded-2xl border border-accent/30 bg-accent-soft p-4 transition hover:shadow-md"
          style={{ '--accent': resume.accent } as CSSProperties}
        >
          <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface text-xl">{resume.icon}</div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium uppercase tracking-wide text-accent-ink">Continue where you left off</div>
            <div dir="auto" className="truncate text-left font-semibold">
              {resume.title}
            </div>
            <div className="text-xs text-muted">
              {resume.subjectName} · {resume.answered}/{resume.total} answered
            </div>
          </div>
          <ArrowRight className="size-5 shrink-0 text-accent-ink" />
        </Link>
      )}

      {catalog.subjects.length === 0 ? (
        <Empty icon="📚" title="No subjects yet">
          {isLocal ? 'Create a subject, add your material, and generate exams from it.' : 'Nothing published yet.'}
        </Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {catalog.subjects.map((s) => {
            const taken = s.exams.filter((e) => examStatus(s.slug, e.id, e.questionCount).state === 'done').length
            return (
              <Link
                key={s.slug}
                to={`/s/${s.slug}`}
                className="accent-scope group rounded-2xl border border-line bg-surface p-5 transition hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lg"
                style={{ '--accent': accentOf(s.color) } as CSSProperties}
              >
                <div className="flex items-start gap-4">
                  <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-accent-soft text-2xl">
                    {s.icon ?? '📘'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 dir="auto" className="truncate text-left text-lg font-semibold">
                      {s.name}
                    </h2>
                    <p className="text-sm text-muted">
                      {s.exams.length} exam{s.exams.length === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>
                <div className="mt-5 flex items-center gap-3 text-xs text-muted">
                  <ProgressBar value={s.exams.length ? (taken / s.exams.length) * 100 : 0} className="flex-1" />
                  <span>
                    {taken}/{s.exams.length} taken
                  </span>
                </div>
              </Link>
            )
          })}
        </div>
      )}

      {creating && <NewSubjectDialog count={catalog.subjects.length} onClose={() => setCreating(false)} />}
    </div>
  )
}

function findResume(catalog: Catalog) {
  const last = lastActive()
  if (!last) return null
  const subject = catalog.subjects.find((s) => s.slug === last.subject)
  const exam = subject?.exams.find((e) => e.id === last.exam)
  const session = loadSession(last.subject, last.exam)
  if (!subject || !exam || !session || session.finishedAt) return null
  return {
    ...last,
    title: exam.title,
    icon: exam.icon ?? subject.icon ?? '📝',
    subjectName: subject.name,
    accent: accentOf(subject.color),
    answered: Object.keys(session.results).length,
    total: exam.questionCount,
  }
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
            <Segmented value={lang} onChange={setLang} options={[{ value: 'en', label: 'English' }, { value: 'ar', label: 'Arabic' }]} />
          </div>
        </Field>
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={!name.trim() || !slug || saving}>
          {saving && <Spinner />} Create
        </Button>
      </form>
    </Dialog>
  )
}
