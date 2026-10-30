import { useState, type CSSProperties } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ArrowLeft, Plus, Settings2, Sparkles, Trash2, X } from 'lucide-react'
import { Dialog, useUi } from '../components/overlays.tsx'
import { Button, Empty, Field, Segmented, Spinner, inputClass } from '../components/ui.tsx'
import { useDelete } from '../components/useDelete.ts'
import { api, isLocal } from '../lib/api.ts'
import { useCatalog } from '../lib/data.tsx'
import { accentOf } from '../lib/format.ts'
import type { Lang, SubjectSummary } from '../lib/schema.ts'
import { ColorPicker, IconPicker } from './Home.tsx'
import ExamsTab from './subject/ExamsTab.tsx'
import GenerationStatus from './subject/GenerationStatus.tsx'
import MaterialTab from './subject/MaterialTab.tsx'
import NewExamSheet from './subject/NewExamSheet.tsx'

const TABS = [
  { id: 'exams', label: 'Exams' },
  { id: 'material', label: 'Material' },
] as const

export default function SubjectPage() {
  const { subject: slug = '' } = useParams()
  const { catalog } = useCatalog()
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState(false)
  const [creating, setCreating] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  if (!catalog) return <Spinner className="mx-auto mt-20 size-6 text-muted" />

  const subject = catalog.subjects.find((s) => s.slug === slug)
  if (!subject)
    return (
      <Empty icon="🗂️" title="Subject not found">
        <Link to="/" className="text-accent-ink underline">
          Back to subjects
        </Link>
      </Empty>
    )

  const tab = (isLocal ? (params.get('tab') ?? 'exams') : 'exams') as (typeof TABS)[number]['id']

  const accent = accentOf(subject.color)
  const lessons = subject.exams.filter((e) => e.lesson).length

  return (
    <div className="accent-scope space-y-6" style={{ '--accent': accent } as CSSProperties}>
      <Link to="/" className="inline-flex items-center gap-1.5 rounded-full py-1 pe-3 text-sm font-medium text-muted transition hover:text-ink">
        <ArrowLeft className="size-4" /> Subjects
      </Link>

      <div className="relative animate-rise overflow-hidden rounded-[28px] border border-line bg-surface p-5 shadow-soft sm:p-7">
        <span aria-hidden className="absolute -end-16 -top-24 size-64 rounded-full opacity-60 blur-2xl" style={{ background: `color-mix(in oklab, ${accent} 28%, transparent)` }} />
        <div className="relative flex flex-wrap items-center gap-4">
          <div
            className="grid size-16 shrink-0 animate-pop place-items-center rounded-[20px] text-[2.1rem] shadow-[inset_0_1px_0_rgb(255_255_255/0.35)]"
            style={{ background: `linear-gradient(140deg, color-mix(in oklab, ${accent} 55%, white), ${accent})` }}
          >
            {subject.icon ?? '📘'}
          </div>
          <div className="min-w-0 flex-1">
            <h1 dir="auto" className="truncate text-left text-[1.7rem] font-bold leading-tight tracking-tight">
              {subject.name}
            </h1>
            <p className="text-sm text-muted">
              {subject.exams.length} exam{subject.exams.length === 1 ? '' : 's'}
              {lessons > 0 && <> · {lessons} with lessons</>}
              {isLocal && <span className="hidden sm:inline"> · content/subjects/{subject.slug}</span>}
            </p>
          </div>
          {isLocal && (
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <Button variant="secondary" size="icon" onClick={() => setEditing(true)} aria-label="Subject settings">
                <Settings2 className="size-4" />
              </Button>
              <Button variant="primary" className="flex-1 sm:flex-none" onClick={() => setCreating(true)}>
                <Sparkles className="size-4" /> New exam
              </Button>
            </div>
          )}
        </div>
      </div>

      {isLocal && <GenerationStatus subject={subject} refreshKey={refreshKey} />}

      {isLocal && (
        <Segmented
          value={tab}
          onChange={(v) => setParams(v === 'exams' ? {} : { tab: v })}
          options={TABS.map((t) => ({ value: t.id, label: t.label }))}
        />
      )}

      {tab === 'exams' && <ExamsTab subject={subject} onNewExam={() => setCreating(true)} />}
      {tab === 'material' && <MaterialTab subject={subject} />}

      {editing && <SubjectSettings subject={subject} onClose={() => setEditing(false)} />}
      {creating && <NewExamSheet subject={subject} onClose={() => setCreating(false)} onStarted={() => setRefreshKey((k) => k + 1)} />}
    </div>
  )
}

function SubjectSettings({ subject, onClose }: { subject: SubjectSummary; onClose: () => void }) {
  const navigate = useNavigate()
  const { toast } = useUi()
  const remove = useDelete()
  const [name, setName] = useState(subject.name)
  const [icon, setIcon] = useState(subject.icon ?? '📘')
  const [color, setColor] = useState(subject.color ?? 'indigo')
  const [lang, setLang] = useState<Lang>(subject.lang)
  const [sections, setSections] = useState(subject.sections.map((s) => ({ original: s, value: s })))
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)
    try {
      await api.updateSubject(subject.slug, {
        name: name.trim(),
        icon,
        color,
        lang,
        sections: sections.map((s) => s.value.trim()).filter(Boolean),
        renames: sections
          .filter((s) => s.original && s.value.trim() && s.value.trim() !== s.original)
          .map((s) => [s.original, s.value.trim()] as [string, string]),
      })
      toast('Saved')
      onClose()
    } catch (e) {
      toast((e as Error).message, { tone: 'error' })
      setSaving(false)
    }
  }

  return (
    <Dialog open title="Subject settings" onClose={onClose}>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <Field label="Name">
          <input dir="auto" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Icon">
          <IconPicker value={icon} onChange={setIcon} />
        </Field>
        <Field label="Color">
          <ColorPicker value={color} onChange={setColor} />
        </Field>
        <Field label="Main language">
          <div>
            <Segmented value={lang} onChange={setLang} options={[{ value: 'en', label: 'English' }, { value: 'ar', label: 'Arabic' }, { value: 'fr', label: 'French' }]} />
          </div>
        </Field>
        <Field label="Sections" hint="Renaming a section moves its exams along. Exams in a removed section show under “Other”.">
          <div className="space-y-2">
            {sections.map((s, i) => (
              <div key={i} className="flex gap-2">
                <input
                  className={inputClass}
                  value={s.value}
                  onChange={(e) => setSections(sections.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}
                />
                <Button variant="ghost" onClick={() => setSections(sections.filter((_, j) => j !== i))} aria-label="Remove section">
                  <X className="size-4" />
                </Button>
              </div>
            ))}
            <Button size="sm" onClick={() => setSections([...sections, { original: '', value: '' }])}>
              <Plus className="size-4" /> Add section
            </Button>
          </div>
        </Field>
        <div className="flex items-center justify-between gap-2 border-t border-line pt-4">
          <Button
            variant="ghost"
            className="text-bad hover:text-bad"
            onClick={() =>
              remove({
                title: `Delete “${subject.name}”?`,
                message: 'The whole subject folder (material, requests and exams) goes to Trash. You can restore it from there.',
                run: () => api.deleteSubject(subject.slug),
                after: () => {
                  onClose()
                  navigate('/')
                },
              })
            }
          >
            <Trash2 className="size-4" /> Delete subject
          </Button>
          <div className="flex gap-2">
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={saving || !name.trim()}>
              Save
            </Button>
          </div>
        </div>
      </form>
    </Dialog>
  )
}
