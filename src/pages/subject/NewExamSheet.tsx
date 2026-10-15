import { useEffect, useMemo, useRef, useState } from 'react'
import { Upload, X } from 'lucide-react'
import { Dialog, useUi } from '../../components/overlays.tsx'
import { Badge, Button, Segmented, Spinner, Switch, cx, inputClass } from '../../components/ui.tsx'
import { EFFORTS, MODELS, api, getEffort, getModel, saveEffort, saveModel, type Batch, type Effort, type Model, type RequestItem } from '../../lib/api.ts'
import { LESSON_HINTS, LESSON_LABELS, TYPE_LABELS, formatDate } from '../../lib/format.ts'
import { LESSON_LENGTHS, type LessonLength, type QuestionType, type SubjectSummary, type Voice } from '../../lib/schema.ts'
import { LANGUAGE, defaultVoice, remember } from '../lesson/AudioSheet.tsx'

type Settings = {
  section: string
  questionsPerExam: number
  exams: number
  difficulty: 'mixed' | 'easy' | 'medium' | 'hard'
  types: QuestionType[]
  lesson: boolean
  lessonLength: LessonLength
  /** Audio recorded after the exam is written: none, the lesson, the questions, or both. */
  audio: 'none' | 'lesson' | 'questions' | 'both'
}

const storageKey = (slug: string) => `exams:new-exam:${slug}`

/** Last used settings for this subject, so the defaults are usually already right. */
function loadSettings(subject: SubjectSummary): Settings {
  const base: Settings = {
    section: subject.sections[0] ?? 'Regular',
    questionsPerExam: 20,
    exams: 1,
    difficulty: 'mixed',
    types: ['mcq'],
    lesson: false,
    lessonLength: 'medium',
    audio: 'none',
  }
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(subject.slug)) ?? '{}')
    return {
      section: subject.sections.includes(saved.section) ? saved.section : base.section,
      questionsPerExam: saved.questionsPerExam ?? base.questionsPerExam,
      exams: saved.exams ?? base.exams,
      difficulty: saved.difficulty ?? base.difficulty,
      types: saved.types?.length ? saved.types : base.types,
      lesson: saved.lesson ?? base.lesson,
      lessonLength: LESSON_LENGTHS.includes(saved.lessonLength) ? saved.lessonLength : base.lessonLength,
      audio: ['none', 'lesson', 'questions', 'both'].includes(saved.audio) ? saved.audio : base.audio,
    }
  } catch {
    return base
  }
}

export default function NewExamSheet({ subject, onClose, onStarted }: { subject: SubjectSummary; onClose: () => void; onStarted: () => void }) {
  const { toast } = useUi()
  const [files, setFiles] = useState<File[]>([])
  const [batches, setBatches] = useState<Batch[]>([])
  const [requests, setRequests] = useState<RequestItem[]>([])
  const [picked, setPicked] = useState<string[]>([])
  const [copy, setCopy] = useState(false)
  const [settings, setSettings] = useState(() => loadSettings(subject))
  const [notes, setNotes] = useState('')
  const [batchTitle, setBatchTitle] = useState('')
  // Exams not to repeat. null = follow the suggestion (exams made from the ticked material).
  const [avoid, setAvoid] = useState<string[] | null>(null)
  const [choosing, setChoosing] = useState(false)
  const [effort, setEffort] = useState<Effort>(getEffort)
  const [model, setModel] = useState<Model>(getModel)
  const [voices, setVoices] = useState<Voice[] | null>(null)
  const [voice, setVoice] = useState('')
  const [voiceError, setVoiceError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSettings((s) => ({ ...s, [k]: v }))

  useEffect(() => {
    api.material(subject.slug).then((b) => setBatches(b.filter((x) => x.files.length > 0)), () => {})
    api.requests(subject.slug).then(setRequests, () => {})
    api.voices().then(
      (list) => {
        setVoices(list)
        setVoice(defaultVoice(list, subject.lang))
      },
      (e: Error) => setVoiceError(e.message),
    )
  }, [subject.slug, subject.lang])

  // What audio to record, given the switches: no lesson means only questions can be voiced.
  const lessonOn = !copy && settings.lesson
  const audioParts =
    settings.audio === 'none' || !voice ? null : { lesson: lessonOn && settings.audio !== 'questions', questions: settings.audio !== 'lesson' || !lessonOn }
  const audioOptions = (lessonOn ? (['none', 'lesson', 'questions', 'both'] as const) : (['none', 'questions'] as const)).map((v) => ({
    value: v,
    label: { none: 'None', lesson: 'Lesson', questions: 'Questions', both: 'Both' }[v],
  }))
  const audioValue = lessonOn ? settings.audio : settings.audio === 'none' ? 'none' : 'questions'

  // Which material each exam was made from (through the request that created it).
  const examMaterial = useMemo(() => {
    const byRequest = new Map(requests.map((r) => [r.id, r.material]))
    const map = new Map<string, string[]>()
    for (const r of requests) for (const id of r.result?.exams ?? []) map.set(id, [...(map.get(id) ?? []), ...r.material])
    for (const e of subject.exams) if (e.request && byRequest.has(e.request)) map.set(e.id, [...(map.get(e.id) ?? []), ...byRequest.get(e.request)!])
    return map
  }, [requests, subject.exams])

  const suggested = subject.exams.filter((e) => (examMaterial.get(e.id) ?? []).some((b) => picked.includes(b))).map((e) => e.id)
  const avoidList = avoid ?? suggested
  const toggleAvoid = (id: string) => setAvoid(avoidList.includes(id) ? avoidList.filter((x) => x !== id) : [...avoidList, id])

  const addFiles = (list: FileList | null) => list && setFiles((f) => [...f, ...list])
  const ready = (files.length > 0 || picked.length > 0) && (copy || settings.types.length > 0) && !busy

  const generate = async () => {
    setBusy(true)
    try {
      const material = [...picked]
      if (files.length) {
        const { name } = await api.createBatch(subject.slug, batchTitle)
        for (const f of files) await api.upload(subject.slug, name, f)
        material.unshift(name)
      }
      localStorage.setItem(storageKey(subject.slug), JSON.stringify(settings))
      const { lesson, lessonLength, ...counts } = settings
      await api.createRequest(subject.slug, {
        ...counts,
        mode: copy ? 'copy' : 'generate',
        material,
        avoidExams: copy ? [] : avoidList,
        language: subject.lang,
        explanationLanguage: 'same',
        scope: 'split',
        copyFormat: 'original',
        lesson: !copy && lesson ? lessonLength : undefined,
        audio: audioParts ? { ...audioParts, voice, speaker: null } : undefined,
        notes: notes.trim(),
      })
      await api.generate(undefined, effort, model).then(
        () => toast('Generating… your exams will show up here'),
        () => toast('Saved. Claude Code is busy — press Generate when it finishes.'),
      )
      onStarted()
      onClose()
    } catch (e) {
      toast((e as Error).message, { tone: 'error' })
      setBusy(false)
    }
  }

  const exams = [...subject.exams].sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  return (
    <Dialog open title="New exam" onClose={onClose} wide>
      <div className="space-y-5">
        <div className="space-y-2">
          <div className="text-sm font-medium">Make questions from</div>
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setOver(true)
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault()
              setOver(false)
              addFiles(e.dataTransfer.files)
            }}
            className={cx('rounded-3xl border-2 border-dashed p-6 text-center transition duration-300', over ? 'scale-[1.01] border-accent bg-accent-soft' : 'border-line hover:border-accent/50')}
          >
            <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent-ink">
              <Upload className="size-6" />
            </span>
            <p className="mt-2 text-sm">
              {copy ? 'Drop photos of the exam' : 'Drop new material'} here, or{' '}
              <button type="button" className="font-medium text-accent-ink underline" onClick={() => picker.current?.click()}>
                choose files
              </button>
            </p>
            <p className="text-xs text-muted">PDFs, photos, screenshots, slides, notes</p>
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                addFiles(e.target.files)
                e.target.value = ''
              }}
            />
            {files.length > 0 && (
              <>
                <input
                  dir="auto"
                  className={cx(inputClass, 'mx-auto mt-3 block max-w-sm')}
                  placeholder="Title for these files (optional), e.g. Lecture 5"
                  value={batchTitle}
                  onChange={(e) => setBatchTitle(e.target.value)}
                />
                <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                  {files.map((f, i) => (
                    <span key={i} className="inline-flex max-w-full items-center gap-1 rounded-lg bg-sunken px-2 py-1 text-xs">
                      <span dir="auto" className="truncate">
                        {f.name}
                      </span>
                      <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label="Remove">
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>

          {batches.length > 0 && (
            <div className="max-h-36 space-y-1 overflow-y-auto">
              {batches.map((b) => (
                <label key={b.name} className="flex items-center gap-2.5 rounded-lg px-2 py-1 text-sm hover:bg-sunken">
                  <input
                    type="checkbox"
                    className="accent-accent"
                    checked={picked.includes(b.name)}
                    onChange={(e) => setPicked(e.target.checked ? [...picked, b.name] : picked.filter((p) => p !== b.name))}
                  />
                  <span dir="auto" className="min-w-0 flex-1 truncate text-left">
                    {b.title ?? b.name}
                    {b.title && <span className="ms-2 text-xs text-muted">{b.name}</span>}
                  </span>
                  {!b.used && <Badge tone="accent">not used yet</Badge>}
                  <span className="text-xs text-muted">{b.files.length} files</span>
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-surface">
          <Switch
            className="px-4 py-3.5"
            checked={copy}
            onChange={setCopy}
            label="Copy a real exam as it is"
            hint="For photos of a past or current exam. Missing answers are solved by Claude and marked."
          />
          {!copy && (
            <div className="space-y-3 px-4 py-3.5">
              <Switch
                checked={settings.lesson}
                onChange={(v) => set('lesson', v)}
                label="📖 Add a lesson"
                hint="Teaches the material before the exam. You can always skip it."
              />
              {settings.lesson && (
                <div className="animate-rise space-y-2">
                  <Segmented
                    value={settings.lessonLength}
                    onChange={(v) => set('lessonLength', v)}
                    options={LESSON_LENGTHS.map((l) => ({ value: l, label: LESSON_LABELS[l] }))}
                  />
                  <p className="text-xs text-muted">{LESSON_HINTS[settings.lessonLength]}</p>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="space-y-3 rounded-3xl border border-line bg-surface px-4 py-3.5">
          <div>
            <div className="text-sm font-semibold">🎧 Audio</div>
            <div className="mt-0.5 text-xs text-muted">Recorded on this PC right after the exam is written, so it can be listened to on your phone too.</div>
          </div>
          <Segmented value={audioValue} onChange={(v) => set('audio', v)} options={audioOptions} />
          {audioValue !== 'none' &&
            (voices ? (
              <select
                className={inputClass}
                value={voice}
                onChange={(e) => {
                  setVoice(e.target.value)
                  remember(`exams:voice:${subject.lang}`, e.target.value)
                }}
              >
                {[...new Set(voices.map((v) => v.language))]
                  .sort((a, b) => Number(b === LANGUAGE[subject.lang]) - Number(a === LANGUAGE[subject.lang]))
                  .map((language) => (
                    <optgroup key={language} label={language}>
                      {voices
                        .filter((v) => v.language === language)
                        .map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                    </optgroup>
                  ))}
              </select>
            ) : (
              <p className="text-xs text-warn">{voiceError ?? 'Asking the voice server for its voices…'}</p>
            ))}
        </div>

        {subject.sections.length > 1 && (
          <div className="space-y-1.5">
            <div className="text-sm font-medium">Section</div>
            <Segmented value={settings.section} onChange={(v) => set('section', v)} options={subject.sections.map((s) => ({ value: s, label: s }))} />
          </div>
        )}

        {!copy && (
          <>
            <div className="flex flex-wrap gap-5">
              <label className="space-y-1.5">
                <span className="block text-sm font-medium">Questions</span>
                <NumberField value={settings.questionsPerExam} min={3} max={60} onChange={(v) => set('questionsPerExam', v)} />
              </label>
              <label className="space-y-1.5">
                <span className="block text-sm font-medium">Exams</span>
                <NumberField value={settings.exams} min={1} max={10} onChange={(v) => set('exams', v)} />
              </label>
              <div className="space-y-1.5">
                <span className="block text-sm font-medium">Difficulty</span>
                <Segmented
                  value={settings.difficulty}
                  onChange={(v) => set('difficulty', v)}
                  options={[
                    { value: 'mixed', label: 'Mixed' },
                    { value: 'easy', label: 'Easy' },
                    { value: 'medium', label: 'Medium' },
                    { value: 'hard', label: 'Hard' },
                  ]}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-sm font-medium">Question types</div>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(TYPE_LABELS) as QuestionType[]).map((t) => {
                  const on = settings.types.includes(t)
                  return (
                    <button
                      type="button"
                      key={t}
                      onClick={() => set('types', on ? settings.types.filter((x) => x !== t) : [...settings.types, t])}
                      className={cx(
                        'rounded-full border px-3 py-1.5 text-sm font-medium transition',
                        on ? 'border-accent bg-accent-soft text-accent-ink' : 'border-line text-muted hover:text-ink',
                      )}
                    >
                      {TYPE_LABELS[t]}
                    </button>
                  )
                })}
              </div>
            </div>

            {exams.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  <span className="font-medium">Don’t repeat questions from</span>
                  <span className="text-muted">
                    {avoidList.length === 0
                      ? avoid
                        ? 'no exams'
                        : 'no exams yet (none were made from the ticked material)'
                      : `${avoidList.length} exam${avoidList.length === 1 ? '' : 's'}${avoid ? '' : ' made from the ticked material'}`}
                  </span>
                  <button type="button" className="font-medium text-accent-ink underline" onClick={() => setChoosing(!choosing)}>
                    {choosing ? 'Done' : 'Change'}
                  </button>
                </div>
                {choosing && (
                  <div className="rounded-xl border border-line p-2">
                    <div className="flex gap-3 px-2 pb-1.5 text-xs">
                      <button type="button" className="font-medium text-accent-ink" onClick={() => setAvoid(exams.map((e) => e.id))}>
                        All
                      </button>
                      <button type="button" className="font-medium text-accent-ink" onClick={() => setAvoid([])}>
                        None
                      </button>
                      {avoid && (
                        <button type="button" className="ms-auto text-muted hover:text-ink" onClick={() => setAvoid(null)}>
                          Back to suggestion
                        </button>
                      )}
                    </div>
                    <div className="max-h-44 space-y-0.5 overflow-y-auto">
                      {exams.map((e) => (
                        <label key={e.id} className="flex items-center gap-2.5 rounded-lg px-2 py-1 text-sm hover:bg-sunken">
                          <input type="checkbox" className="accent-accent" checked={avoidList.includes(e.id)} onChange={() => toggleAvoid(e.id)} />
                          <span dir="auto" className="min-w-0 flex-1 truncate text-left">
                            {e.title}
                          </span>
                          <span className="text-xs text-muted">
                            {e.section} · {formatDate(e.createdAt)}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        <textarea
          dir="auto"
          rows={2}
          className={inputClass}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Anything Claude should know? (optional) e.g. focus on chapter 3"
        />

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="text-sm font-medium">Model</span>
          <Segmented
            value={model}
            onChange={(v) => {
              setModel(v)
              saveModel(v)
            }}
            options={MODELS.map((m) => ({ value: m.value, label: m.label }))}
          />
          <span className="text-sm font-medium">Effort</span>
          <Segmented
            value={effort}
            onChange={(v) => {
              setEffort(v)
              saveEffort(v)
            }}
            options={EFFORTS.map((e) => ({ value: e.value, label: e.label }))}
          />
        </div>

        <Button variant="primary" size="lg" className="w-full" disabled={!ready} onClick={generate}>
          {busy && <Spinner />} Generate
        </Button>
      </div>
    </Dialog>
  )
}

/** Type any number freely; it's kept within min–max when you leave the field. */
function NumberField({ value, min, max, onChange }: { value: number; min: number; max: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value))
  const commit = () => {
    const n = Math.min(max, Math.max(min, Math.round(Number(text)) || min))
    setText(String(n))
    onChange(n)
  }
  return (
    <input
      inputMode="numeric"
      size={6}
      className={cx(inputClass, 'w-24')}
      value={text}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, '')
        setText(digits)
        const n = Number(digits)
        if (digits && n >= min && n <= max) onChange(n)
      }}
      onBlur={commit}
    />
  )
}
