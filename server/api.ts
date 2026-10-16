// Local-only API (exists only under `npm run dev`). Every action maps to files under content/.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { ExamSchema, RequestSchema, SubjectSchema } from '../src/lib/schema.ts'
import type { ExamRequest, Subject } from '../src/lib/schema.ts'
import { audioDir, deleteFromAzure, makeAudio, voices, type AudioTarget } from './audio.ts'
import { forgetRun, generateStatus, isRunning, startQueue, stopRun } from './generate.ts'
import { HttpError, P, listDirs, listFiles, readJson, safeName, seg, slugify, today, uniquePath, writeJson } from './paths.ts'
import { listTrash, moveToTrash, purgeFromTrash, restoreFromTrash } from './trash.ts'

type Ctx = { req: IncomingMessage; params: Record<string, string>; query: URLSearchParams; body: () => Promise<any> }
type Route = { method: string; pattern: RegExp; keys: string[]; handler: (ctx: Ctx) => unknown }

const routes: Route[] = []
function route(method: string, pattern: string, handler: Route['handler']) {
  const keys: string[] = []
  const source = pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)'))
  routes.push({ method, pattern: new RegExp(`^${source}$`), keys, handler })
}

export async function handleApi(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://localhost')
  for (const r of routes) {
    if (r.method !== req.method) continue
    const m = r.pattern.exec(url.pathname)
    if (!m) continue
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]))
    try {
      const out = await r.handler({ req, params, query: url.searchParams, body: () => readBody(req) })
      return send(res, 200, out ?? { ok: true })
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500
      if (status === 500) console.error(e)
      return send(res, status, { error: (e as Error).message })
    }
  }
  send(res, 404, { error: 'Unknown API route' })
}

function send(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(data))
}

async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = []
  for await (const c of req) chunks.push(c as Buffer)
  const text = Buffer.concat(chunks).toString('utf8')
  return text ? JSON.parse(text) : {}
}

const subjectDir = (s: string) => {
  const dir = path.join(P.subjects, seg(s))
  if (!fs.existsSync(path.join(dir, 'subject.json'))) throw new HttpError(404, `No subject "${s}"`)
  return dir
}
const examFile = (s: string, id: string) => {
  const file = path.join(subjectDir(s), 'exams', `${seg(id)}.json`)
  if (!fs.existsSync(file)) throw new HttpError(404, 'Exam not found')
  return file
}
/** Resolves a path inside `base`, refusing anything that escapes it. */
const inside = (base: string, rel: string) => {
  const abs = path.resolve(base, rel)
  if (!abs.startsWith(base + path.sep)) throw new HttpError(400, 'Bad path')
  return abs
}

function listRequests(dir: string): (ExamRequest & { id: string })[] {
  const reqDir = path.join(dir, 'requests')
  return listFiles(reqDir, '.json')
    .flatMap((name) => {
      const parsed = RequestSchema.safeParse(readJson(path.join(reqDir, name)))
      return parsed.success ? [{ ...parsed.data, id: name.slice(0, -5) }] : []
    })
    .sort((a, b) => b.id.localeCompare(a.id))
}

/** Optional title you give a material batch, kept in a hidden .title file inside its folder. */
function readTitle(dir: string): string | undefined {
  try {
    return fs.readFileSync(path.join(dir, '.title'), 'utf8').trim() || undefined
  } catch {
    return undefined
  }
}

function writeTitle(dir: string, title: unknown) {
  const t = String(title ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
  if (t) fs.writeFileSync(path.join(dir, '.title'), t + '\n')
  else fs.rmSync(path.join(dir, '.title'), { force: true })
}

function walk(dir: string, prefix = ''): { path: string; size: number }[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    if (d.name.startsWith('.')) return []
    const rel = prefix ? `${prefix}/${d.name}` : d.name
    if (d.isDirectory()) return walk(path.join(dir, d.name), rel)
    return [{ path: rel, size: fs.statSync(path.join(dir, d.name)).size }]
  })
}

// ── Subjects ────────────────────────────────────────────────────────────────

route('POST', '/api/subjects', async ({ body }) => {
  const b = await body()
  const slug = slugify(String(b.slug || b.name || ''))
  if (!slug) throw new HttpError(400, 'Give the subject a folder name using English letters (e.g. "arabic")')
  const dir = path.join(P.subjects, slug)
  if (fs.existsSync(dir)) throw new HttpError(409, `A subject folder "${slug}" already exists`)
  const subject = SubjectSchema.parse({
    name: b.name,
    icon: b.icon || '📘',
    color: b.color || 'indigo',
    lang: b.lang || 'en',
    sections: b.sections?.length ? b.sections : ['Regular', 'Midterm', 'Final'],
    createdAt: new Date().toISOString(),
  })
  for (const sub of ['material', 'requests', 'exams']) fs.mkdirSync(path.join(dir, sub), { recursive: true })
  writeJson(path.join(dir, 'subject.json'), subject)
  return { slug }
})

route('PATCH', '/api/subjects/:s', async ({ params, body }) => {
  const dir = subjectDir(params.s)
  const b = await body()
  const current = readJson<Subject>(path.join(dir, 'subject.json'))
  const next = SubjectSchema.parse({
    ...current,
    ...Object.fromEntries(['name', 'icon', 'color', 'lang', 'sections'].filter((k) => k in b).map((k) => [k, b[k]])),
  })
  writeJson(path.join(dir, 'subject.json'), next)
  // Renamed sections: move their exams along.
  const renames: [string, string][] = (b.renames ?? []).filter(([from, to]: string[]) => from && to && from !== to)
  if (renames.length)
    for (const name of listFiles(path.join(dir, 'exams'), '.json')) {
      const file = path.join(dir, 'exams', name)
      const exam = readJson<{ section: string }>(file)
      const hit = renames.find(([from]) => from === exam.section)
      if (hit) writeJson(file, { ...exam, section: hit[1] })
    }
  return next
})

route('DELETE', '/api/subjects/:s', ({ params }) => {
  const dir = subjectDir(params.s)
  const { name } = readJson<Subject>(path.join(dir, 'subject.json'))
  const item = moveToTrash(dir, { kind: 'subject', label: name, subject: params.s })
  deleteFromAzure(seg(params.s))
  return item
})

// ── Material ────────────────────────────────────────────────────────────────

route('GET', '/api/subjects/:s/material', ({ params }) => {
  const dir = subjectDir(params.s)
  // A request lists whole folders ("<folder>") or single files ("<folder>/<file>").
  const used = new Set(listRequests(dir).flatMap((r) => r.material))
  const materialDir = path.join(dir, 'material')
  return listDirs(materialDir)
    .map((name) => {
      const files = walk(path.join(materialDir, name)).map((f) => ({ ...f, used: used.has(name) || used.has(`${name}/${f.path}`) }))
      return { name, title: readTitle(path.join(materialDir, name)), used: files.some((f) => f.used), files }
    })
    .reverse()
})

route('POST', '/api/subjects/:s/material', async ({ params, body }) => {
  const b = await body()
  const dir = uniquePath(path.join(subjectDir(params.s), 'material', today()))
  fs.mkdirSync(dir, { recursive: true })
  writeTitle(dir, b.title)
  return { name: path.basename(dir) }
})

route('PATCH', '/api/subjects/:s/material/:batch', async ({ params, body }) => {
  const dir = path.join(subjectDir(params.s), 'material', seg(params.batch))
  if (!fs.existsSync(dir)) throw new HttpError(404, 'Batch not found')
  writeTitle(dir, (await body()).title)
})

route('PUT', '/api/subjects/:s/material/:batch/upload', async ({ req, params, query }) => {
  const dir = path.join(subjectDir(params.s), 'material', seg(params.batch))
  const name = safeName(path.basename(query.get('name') ?? ''))
  if (!name) throw new HttpError(400, 'Missing file name')
  fs.mkdirSync(dir, { recursive: true })
  const dest = uniquePath(path.join(dir, name))
  await pipeline(req, fs.createWriteStream(dest))
  return { name: path.basename(dest) }
})

route('DELETE', '/api/subjects/:s/material/:batch', ({ params }) => {
  const dir = path.join(subjectDir(params.s), 'material', seg(params.batch))
  return moveToTrash(dir, { kind: 'batch', label: readTitle(dir) ?? params.batch, subject: params.s })
})

route('DELETE', '/api/subjects/:s/material/:batch/file', ({ params, query }) => {
  const batchDir = path.join(subjectDir(params.s), 'material', seg(params.batch))
  const rel = query.get('path') ?? ''
  return moveToTrash(inside(batchDir, rel), { kind: 'file', label: `${params.batch}/${rel}`, subject: params.s })
})

route('POST', '/api/open', async ({ body }) => {
  const b = await body()
  let dir = subjectDir(b.subject)
  if (b.batch) dir = path.join(dir, 'material', seg(b.batch))
  else if (b.folder) dir = path.join(dir, seg(b.folder))
  fs.mkdirSync(dir, { recursive: true })
  const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open'
  spawn(opener, [dir], { detached: true, stdio: 'ignore' }).unref()
})

// ── Requests ────────────────────────────────────────────────────────────────

route('GET', '/api/subjects/:s/requests', ({ params }) => listRequests(subjectDir(params.s)))

route('POST', '/api/subjects/:s/requests', async ({ params, body }) => {
  const dir = subjectDir(params.s)
  const input = await body()
  if (input.mode === 'edit') {
    const file = examFile(params.s, String(input.exam))
    const exam = readJson<{ title?: string; request?: string }>(file)
    // Claude checks facts against the material the exam was made from.
    input.material = listRequests(dir).find((r) => r.id === exam.request)?.material ?? []
    // The version before the edit goes to Trash (a copy), so the edit can be undone.
    moveToTrash(file, { kind: 'version', label: `Before an edit: ${exam.title ?? input.exam}`, subject: params.s }, true)
  }
  const request = RequestSchema.parse({ ...input, status: 'pending', createdAt: new Date().toISOString() })
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15) // 20260926-143210
  const file = uniquePath(path.join(dir, 'requests', `${stamp}.json`))
  writeJson(file, request)
  return { id: path.basename(file, '.json') }
})

route('POST', '/api/subjects/:s/requests/:id/retry', ({ params }) => {
  const file = path.join(subjectDir(params.s), 'requests', `${seg(params.id)}.json`)
  const { result: _result, completedAt: _completedAt, ...request } = readJson<ExamRequest>(file)
  writeJson(file, { ...request, status: 'pending' })
  forgetRun(`${seg(params.s)}/${seg(params.id)}`)
})

route('DELETE', '/api/subjects/:s/requests/:id', ({ params }) => {
  if (isRunning(`${seg(params.s)}/${seg(params.id)}`)) throw new HttpError(409, 'Claude is working on this request. Stop it first.')
  const file = path.join(subjectDir(params.s), 'requests', `${seg(params.id)}.json`)
  return moveToTrash(file, { kind: 'request', label: `Request ${params.id}`, subject: params.s })
})

// ── Exams ───────────────────────────────────────────────────────────────────

route('PATCH', '/api/subjects/:s/exams/:id', async ({ params, body }) => {
  const file = examFile(params.s, params.id)
  const b = await body()
  const exam = readJson<Record<string, unknown>>(file)
  if (typeof b.title === 'string' && b.title.trim()) exam.title = b.title.trim()
  if (typeof b.section === 'string' && b.section.trim()) exam.section = b.section.trim()
  writeJson(file, exam)
})

route('DELETE', '/api/subjects/:s/exams/:id', ({ params }) => {
  const file = examFile(params.s, params.id)
  const { title } = readJson<{ title: string }>(file)
  // Its audio goes to Trash with it, and off Azure right away (a restored exam's audio goes up on the next publish).
  const item = moveToTrash(file, { kind: 'exam', label: title, subject: params.s, audio: audioDir(seg(params.s), seg(params.id)) })
  deleteFromAzure(`${seg(params.s)}/audio/${seg(params.id)}`)
  return item
})

route('POST', '/api/subjects/:s/exams/:id/flag', async ({ params, body }) => {
  const file = examFile(params.s, params.id)
  const { questionId, reason } = await body()
  const exam = readJson<{ questions: { id: string; flag?: unknown }[] }>(file)
  const q = exam.questions.find((x) => String(x.id) === String(questionId))
  if (!q) throw new HttpError(404, 'Question not found')
  if (reason?.trim()) q.flag = { reason: reason.trim(), at: new Date().toISOString() }
  else delete q.flag
  writeJson(file, exam)
})

// ── Lesson audio (read by the local voice server) ───────────────────────────

route('GET', '/api/tts/voices', () => voices())

/** Records one piece of an exam's audio; the app calls it piece by piece to show progress. */
async function recordPiece(params: Record<string, string>, body: () => Promise<any>, target: AudioTarget) {
  const exam = ExamSchema.parse(readJson(examFile(params.s, params.id)))
  const { voice, speaker } = await body()
  if (typeof voice !== 'string' || !voice) throw new HttpError(400, 'Pick a voice')
  return { audio: await makeAudio(seg(params.s), seg(params.id), exam, target, voice, typeof speaker === 'string' && speaker ? speaker : null) }
}
const pageNumber = (v: string) => {
  const n = Number(v)
  if (!Number.isInteger(n) || n < 0) throw new HttpError(400, 'Bad page')
  return n
}
route('POST', '/api/subjects/:s/exams/:id/audio/page/:page', ({ params, body }) => recordPiece(params, body, { kind: 'page', page: pageNumber(params.page) }))
route('POST', '/api/subjects/:s/exams/:id/audio/check/:page', ({ params, body }) => recordPiece(params, body, { kind: 'check', page: pageNumber(params.page) }))
route('POST', '/api/subjects/:s/exams/:id/audio/question/:qid', ({ params, body }) => recordPiece(params, body, { kind: 'question', id: params.qid }))

// ── Trash ───────────────────────────────────────────────────────────────────

route('GET', '/api/trash', () => listTrash())
route('POST', '/api/trash/:id/restore', ({ params }) => ({ restored: restoreFromTrash(params.id) }))
route('DELETE', '/api/trash/:id', ({ params }) => purgeFromTrash(params.id))

// ── Publish (builds the single-file site and pushes it to GitHub Pages) ─────

route(
  'POST',
  '/api/publish',
  () =>
    new Promise((resolve, reject) => {
      const proc = spawn(process.execPath, ['scripts/publish.mjs'], { cwd: P.root, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } })
      let out = ''
      proc.stdout.on('data', (d) => (out += d))
      proc.stderr.on('data', (d) => (out += d))
      proc.on('error', reject)
      proc.on('close', (code) => {
        if (code === 0) return resolve({ url: /https:\/\/\S+\.github\.io\/\S*/.exec(out)?.[0] })
        const tail = out.trim().split('\n').slice(-8).join('\n')
        reject(new HttpError(500, tail || `Publishing failed (exit ${code})`))
      })
    }),
)

// ── Generate (runs Claude Code) ─────────────────────────────────────────────

route('GET', '/api/generate', () => generateStatus())
/** Starts waiting requests while there's room (up to 3 runs at once); `retry` queues a stopped run's request again. */
route('POST', '/api/generate', async ({ body }) => {
  startQueue(await body())
  return generateStatus()
})
/** Stops a run, or dismisses one that ended. */
route('DELETE', '/api/generate', ({ query }) => stopRun(query.get('key') ?? ''))
