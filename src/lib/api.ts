// Client for the local API in server/api.ts. Only available under `npm run dev`.
import type { ExamAudio, ExamRequest, Lang, Subject, Voice } from './schema.ts'

/** Local-only UI (create, delete, generate, publish). Never in the published page, which carries its exams inline. */
export const isLocal = import.meta.env.DEV && !document.getElementById('exams-data')

/** Claude Code model for generation runs. Remembered in this browser. */
export const MODELS = [
  { value: 'opus', label: 'Opus' },
  { value: 'sonnet', label: 'Sonnet' },
] as const
export type Model = (typeof MODELS)[number]['value']
export function getModel(): Model {
  try {
    const v = localStorage.getItem('exams:model')
    return MODELS.some((m) => m.value === v) ? (v as Model) : 'opus'
  } catch {
    return 'opus'
  }
}
export function saveModel(model: Model) {
  try {
    localStorage.setItem('exams:model', model)
  } catch {
    // ignore
  }
}

/** Claude Code effort for generation runs (same levels for both models). Remembered in this browser. */
export const EFFORTS = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'xhigh', label: 'Extra high' },
  { value: 'max', label: 'Max' },
] as const
export type Effort = (typeof EFFORTS)[number]['value']
export function getEffort(): Effort {
  try {
    const v = localStorage.getItem('exams:effort')
    return EFFORTS.some((e) => e.value === v) ? (v as Effort) : 'high'
  } catch {
    return 'high'
  }
}
export function saveEffort(effort: Effort) {
  try {
    localStorage.setItem('exams:effort', effort)
  } catch {
    // ignore
  }
}

/** A material folder; `used` = some request already used it (whole or that file). */
export type Batch = { name: string; title?: string; used: boolean; files: { path: string; size: number; used: boolean }[] }
export type RequestItem = ExamRequest & { id: string }
/** A request as the app sends it (the server adds status and dates). Omit each kind on its own. */
type OmitEach<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
export type NewRequest = OmitEach<ExamRequest, 'status' | 'createdAt' | 'completedAt' | 'result'>
export type TrashItem = {
  id: string
  kind: 'subject' | 'exam' | 'batch' | 'file' | 'request' | 'version'
  label: string
  subject: string
  originalPath: string
  deletedAt: string
}
/** One run of Claude Code: a request (`<subject>/<requestId>`) or a subject's flagged questions (`<subject>/flags`). */
export type GenerateRun = {
  key: string
  subject: string
  request?: string
  label: string
  model: Model
  effort: Effort
  startedAt: string
  /** Set when Claude Code exits. */
  outcome?: 'done' | 'failed' | 'stopped'
  exitCode?: number | null
  /** After Claude, while the request's audio waits for its turn or is being recorded. */
  audio?: 'waiting' | 'recording'
  /** Set once the run and its audio are over. */
  endedAt?: string
  log: string[]
}
/** The last publish, from the button or `auto` (on its own once generation and its audio were done). */
export type PublishResult = { ok: boolean; auto: boolean; at: string; url?: string; message?: string }
/** Up to `max` runs at once; `queue` is the requests waiting for one, oldest first; `publish` is publishing's state. */
export type GenerateStatus = {
  max: number
  runs: GenerateRun[]
  queue: { key: string; subject: string; request: string; label: string }[]
  publish: { running: boolean; auto: boolean; last?: PublishResult }
}
export type NewSubject = { name: string; slug: string; icon: string; color: string; lang: Lang; sections: string[] }
export type SubjectUpdate = Partial<Subject> & { renames?: [string, string][] }

async function call<T = unknown>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`)
  return data as T
}

const e = encodeURIComponent
const subj = (s: string) => `/api/subjects/${e(s)}`

export const api = {
  createSubject: (body: NewSubject) => call<{ slug: string }>('POST', '/api/subjects', body),
  updateSubject: (s: string, body: SubjectUpdate) => call('PATCH', subj(s), body),
  deleteSubject: (s: string) => call<TrashItem>('DELETE', subj(s)),

  material: (s: string) => call<Batch[]>('GET', `${subj(s)}/material`),
  createBatch: (s: string, title: string) => call<{ name: string }>('POST', `${subj(s)}/material`, { title }),
  renameBatch: (s: string, batch: string, title: string) => call('PATCH', `${subj(s)}/material/${e(batch)}`, { title }),
  upload: async (s: string, batch: string, file: File) => {
    const res = await fetch(`${subj(s)}/material/${e(batch)}/upload?name=${e(file.name)}`, { method: 'PUT', body: file })
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `Upload failed (${res.status})`)
  },
  deleteBatch: (s: string, batch: string) => call<TrashItem>('DELETE', `${subj(s)}/material/${e(batch)}`),
  deleteFile: (s: string, batch: string, path: string) =>
    call<TrashItem>('DELETE', `${subj(s)}/material/${e(batch)}/file?path=${e(path)}`),
  open: (s: string, batch?: string) => call('POST', '/api/open', { subject: s, batch }),

  requests: (s: string) => call<RequestItem[]>('GET', `${subj(s)}/requests`),
  createRequest: (s: string, body: NewRequest) => call<{ id: string }>('POST', `${subj(s)}/requests`, body),
  deleteRequest: (s: string, id: string) => call<TrashItem>('DELETE', `${subj(s)}/requests/${e(id)}`),
  retryRequest: (s: string, id: string) => call('POST', `${subj(s)}/requests/${e(id)}/retry`),

  updateExam: (s: string, id: string, body: { title?: string; section?: string }) =>
    call('PATCH', `${subj(s)}/exams/${e(id)}`, body),
  deleteExam: (s: string, id: string) => call<TrashItem>('DELETE', `${subj(s)}/exams/${e(id)}`),
  flag: (s: string, id: string, questionId: string, reason: string) =>
    call('POST', `${subj(s)}/exams/${e(id)}/flag`, { questionId, reason }),

  trash: () => call<TrashItem[]>('GET', '/api/trash'),
  restore: (id: string) => call<{ restored: string }>('POST', `/api/trash/${e(id)}/restore`),
  purge: (id: string) => call('DELETE', `/api/trash/${e(id)}`),

  publish: () => call<{ url?: string }>('POST', '/api/publish'),

  voices: () => call<Voice[]>('GET', '/api/tts/voices'),
  /** Records one lesson page, quick check (by page number) or question (by id); returns the exam's audio now. */
  recordAudio: (s: string, id: string, kind: 'page' | 'check' | 'question', key: number | string, voice: string, speaker: string | null) =>
    call<{ audio: ExamAudio | null }>('POST', `${subj(s)}/exams/${e(id)}/audio/${kind}/${e(String(key))}`, { voice, speaker }),

  generateStatus: () => call<GenerateStatus>('GET', '/api/generate'),
  /** Starts waiting requests while there's room; `retry` is a stopped run's key, to queue its request again. */
  generate: ({ effort = getEffort(), model = getModel(), retry }: { effort?: Effort; model?: Model; retry?: string } = {}) =>
    call<GenerateStatus>('POST', '/api/generate', { effort, model, retry }),
  /** Stops a run, or dismisses one that ended. */
  stopGenerate: (key: string) => call('DELETE', `/api/generate?key=${e(key)}`),
}
