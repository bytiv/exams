// Runs Claude Code headless (`claude -p "/generate-exams <subject>/<request>"`, Opus or Sonnet) for the app's requests
// and keeps a readable log of each run. Up to MAX_RUNS run at once, each on its own request; the rest wait in a queue,
// oldest first, and start as runs finish. A subject's flagged questions get a run of their own. After a run, the audio
// its request asked for goes into a single line: one request's audio after another, never two at once. Once every
// run and its audio are done, the exams are published (no new run starts while that's under way).
import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { ExamSchema, RequestSchema, type ExamRequest } from '../src/lib/schema.ts'
import { changedAudio, makeAudio, type AudioTarget } from './audio.ts'
import { HttpError, P, listDirs, listFiles, readJson, writeJson } from './paths.ts'
import { isPublishing, publish, publishStatus } from './publish.ts'

export const MODELS = ['opus', 'sonnet']
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max']
export const MAX_RUNS = 3
// The stuck check. Claude Code prints as it thinks and as its background agents work, and no command it runs lasts
// over 10 minutes, so a run it has printed nothing for in QUIET_WARN is said to be quiet, and one silent for QUIET_STOP
// is stopped, so its slot frees up and its request waits for Retry.
const QUIET_WARN = 10 * 60_000
const QUIET_STOP = 30 * 60_000

/** Work for one run: a request (key `<subject>/<requestId>`) or a subject's flagged questions (`<subject>/flags`). */
type Work = {
  key: string
  subject: string
  /** Missing for flagged questions. */
  request?: string
  /** The exam an edit changes. */
  exam?: string
  label: string
  /** Its place in the queue: when the request was made, or the oldest flag. */
  since: string
  model?: string
  effort?: string
}

type Run = Omit<Work, 'model' | 'effort'> & {
  model: string
  effort: string
  proc: ChildProcess | null
  log: string[]
  startedAt: string
  /** When Claude Code last printed anything (its background agents included): the stuck check's clock. */
  lastOutput: number
  /** Set while the stuck check has said the run went quiet. */
  quiet?: boolean
  /** The background agents Claude Code has going, by task id: what each is doing. */
  agents: Map<string, string>
  stopping?: boolean
  /** Set when Claude Code exits: done, failed (Claude couldn't do the request), or stopped before finishing. */
  outcome?: 'done' | 'failed' | 'stopped'
  exitCode?: number | null
  /** After Claude, while the request's audio waits for its turn in the audio line or is being recorded. */
  audio?: 'waiting' | 'recording'
  endedAt?: string
}

type State = {
  runs: Map<string, Run>
  /** Model and effort for work that has none of its own (flags, older requests): the latest picked in the app. */
  defaults: { model: string; effort: string }
  /** The audio line: each finished request's audio is recorded after the audio queued before it. */
  audio: Promise<void>
  /** Requests whose audio is in the line. */
  audioKeys: Set<string>
  /** A run finished with something new since the last publish: publish once everything is done. */
  publishPending?: boolean
  stuckCheck?: ReturnType<typeof setInterval>
}
// Kept on globalThis so a dev-server reload (which re-imports this file) still knows the runs in progress.
const state: State = ((globalThis as { __examsRuns?: State }).__examsRuns ??= {
  runs: new Map(),
  defaults: { model: 'opus', effort: 'high' },
  audio: Promise.resolve(),
  audioKeys: new Set(),
})
// Replaced on a dev-server reload, so the check runs this file's code.
clearInterval(state.stuckCheck)
state.stuckCheck = setInterval(checkStuck, 60_000)
state.stuckCheck.unref()

const requestFile = (subject: string, id: string) => path.join(P.subjects, subject, 'requests', `${id}.json`)
const examFile = (subject: string, id: string) => path.join(P.subjects, subject, 'exams', `${id}.json`)

/** A JSON file, or undefined when it's missing or half-written. */
function tryRead<T = unknown>(file: string): T | undefined {
  try {
    return readJson<T>(file)
  } catch {
    return undefined
  }
}

/** The runs (going, recording audio, or ended this session) and the requests waiting for one, oldest first. */
export function generateStatus() {
  // A request discarded after its run ended takes the run with it.
  for (const [key, run] of state.runs)
    if (run.endedAt && run.request && !fs.existsSync(requestFile(run.subject, run.request))) state.runs.delete(key)
  const runs = [...state.runs.values()].map(({ proc: _proc, agents: _agents, log, ...run }) => ({ ...run, log: log.slice(-400) }))
  const queue = waitingRequests().map(({ key, subject, request, label }) => ({ key, subject, request, label }))
  return { max: MAX_RUNS, runs, queue, publish: publishStatus() }
}

/** Starts waiting work while there's room. `model`/`effort` become the defaults; `retry` re-queues a run that stopped. */
export function startQueue({ model, effort, retry }: { model?: unknown; effort?: unknown; retry?: unknown }) {
  if (model !== undefined) {
    if (!MODELS.includes(String(model))) throw new HttpError(400, `Unknown model "${model}"`)
    state.defaults.model = String(model)
  }
  if (effort !== undefined) {
    if (!EFFORTS.includes(String(effort))) throw new HttpError(400, `Unknown effort "${effort}"`)
    state.defaults.effort = String(effort)
  }
  if (typeof retry === 'string') forgetRun(retry)
  pump()
}

/** Stops a run, or dismisses one that already ended. */
export function stopRun(key: string) {
  const run = state.runs.get(key)
  if (!run) return
  if (run.endedAt) return void state.runs.delete(key)
  if (!run.proc) return // its audio is recording; that finishes on its own
  run.stopping = true
  run.proc.kill('SIGTERM')
}

/** Says when a run has gone quiet, and stops one that stays silent (forcing it if it doesn't stop when asked). */
function checkStuck() {
  const minutes = (ms: number) => `${ms / 60_000} minutes`
  for (const run of state.runs.values()) {
    if (!run.proc) continue
    const quiet = Date.now() - run.lastOutput // NaN, so never quiet, for a run started before a reload added the check
    if (run.stopping) {
      if (quiet >= QUIET_STOP + 60_000) run.proc.kill('SIGKILL')
    } else if (quiet >= QUIET_STOP) {
      run.log.push(`⏳ Nothing from Claude Code for ${minutes(QUIET_STOP)}, so it's being stopped. Retry to run it again.`)
      stopRun(run.key)
    } else if (quiet >= QUIET_WARN && !run.quiet) {
      run.quiet = true
      const waitingOn = [...run.agents.values()].map((a) => ` It's waiting for a background agent: ${a}.`).join('')
      run.log.push(`⏳ Nothing from Claude Code for ${minutes(QUIET_WARN)}.${waitingOn} If it stays quiet, it's stopped at ${minutes(QUIET_STOP)}.`)
    }
  }
}

/** Whether Claude is working on this request right now. */
export const isRunning = (key: string) => !!state.runs.get(key) && !state.runs.get(key)!.outcome

/** Forgets how a run ended, so its request can be queued again (Retry). */
export function forgetRun(key: string) {
  if (state.runs.get(key)?.endedAt) state.runs.delete(key)
}

/** Starts the oldest waiting work while fewer than MAX_RUNS runs are going, skipping work that clashes with a run. */
function pump() {
  if (isPublishing()) return // the publish snapshot must not catch a run half-way; publishing pumps when it's done
  const active = [...state.runs.values()].filter((r) => !r.outcome)
  for (const work of [...waitingRequests(), ...flaggedWork()].sort((a, b) => a.since.localeCompare(b.since))) {
    if (active.length >= MAX_RUNS) return
    if (!active.some((r) => clashes(r, work))) active.push(start(work))
  }
}

/** Runs that change existing exams don't overlap: two edits of one exam, or a subject's flags and its edits. */
function clashes(a: Work, b: Work) {
  if (a.subject !== b.subject) return false
  const changesExams = (w: Work) => !w.request || !!w.exam
  if (!a.request || !b.request) return changesExams(a) && changesExams(b)
  return !!a.exam && a.exam === b.exam
}

/** Pending requests no run has taken, oldest first. A run that stopped keeps its request out until it's retried. */
function waitingRequests(): Work[] {
  const work = listDirs(P.subjects).flatMap((subject) =>
    listFiles(path.join(P.subjects, subject, 'requests'), '.json').flatMap((name): Work[] => {
      const request = name.slice(0, -5)
      const key = `${subject}/${request}`
      const parsed = RequestSchema.safeParse(tryRead(requestFile(subject, request)))
      if (!parsed.success || parsed.data.status !== 'pending' || state.runs.has(key)) return []
      const r = parsed.data
      const exam = r.mode === 'edit' ? r.exam : undefined
      return [{ key, subject, request, exam, label: describe(subject, r), since: r.createdAt, model: r.model, effort: r.effort }]
    }),
  )
  return work.sort((a, b) => a.since.localeCompare(b.since))
}

/** A run for each subject with flagged questions, unless one is going or nothing was flagged since the last one. */
function flaggedWork(): Work[] {
  return listDirs(P.subjects).flatMap((subject): Work[] => {
    const key = `${subject}/flags`
    const dir = path.join(P.subjects, subject, 'exams')
    const flagged = listFiles(dir, '.json')
      .flatMap((name) => tryRead<{ questions?: { flag?: { at?: string } }[] }>(path.join(dir, name))?.questions ?? [])
      .flatMap((q) => (q.flag ? [q.flag.at ?? ''] : []))
      .sort()
    const last = state.runs.get(key)
    if (!flagged.length || (last && (!last.endedAt || flagged.every((at) => at <= last.startedAt)))) return []
    return [{ key, subject, label: 'Fixes for flagged questions', since: flagged[0] }]
  })
}

/** A short name for a request in the app: `3 exams from Lecture 5`, `Edit of “Midterm 2025”`… */
function describe(subject: string, r: ExamRequest) {
  if (r.mode === 'edit') return `Edit of “${tryRead<{ title?: string }>(examFile(subject, r.exam))?.title ?? r.exam}”`
  const from = r.material.map((m) => materialName(subject, m)).join(', ')
  return r.mode === 'copy' ? `Copy of the exam in ${from}` : `${r.exams} exam${r.exams === 1 ? '' : 's'} from ${from}`
}

/** A material folder by its title (or its name), or a single file by its name. */
function materialName(subject: string, entry: string) {
  const [folder, ...file] = entry.split('/')
  if (file.length) return file.join('/')
  try {
    return fs.readFileSync(path.join(P.subjects, subject, 'material', folder, '.title'), 'utf8').trim() || folder
  } catch {
    return folder
  }
}

function start(work: Work): Run {
  const model = work.model ?? state.defaults.model
  const effort = work.effort ?? state.defaults.effort
  const prompt = `/generate-exams ${work.key}`
  // The project settings (allowed commands, the exam-check hook) are passed in directly, so runs get them even in a
  // folder Claude Code hasn't been told to trust (e.g. after the app moves).
  const settings = path.join(P.root, '.claude', 'settings.json')
  const proc = spawn(
    'claude',
    ['-p', prompt, '--model', model, '--effort', effort, '--permission-mode', 'acceptEdits', '--settings', settings, '--output-format', 'stream-json', '--verbose', '--include-partial-messages'],
    { cwd: P.root, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] },
  )
  const run: Run = {
    ...work,
    model,
    effort,
    proc,
    log: [`$ claude -p "${prompt}" --model ${model} --effort ${effort}`],
    startedAt: new Date().toISOString(),
    lastOutput: Date.now(),
    agents: new Map(),
  }
  state.runs.delete(work.key) // a new run of the same work goes to the end of the list
  state.runs.set(work.key, run)
  const push = (line: string) => line && run.log.push(line)
  const heard = () => {
    run.lastOutput = Date.now()
    if (run.quiet) run.log.push('Claude Code is working again')
    run.quiet = false
  }

  let buffer = ''
  const thinking: Thinking = {}
  proc.stdout?.on('data', (chunk) => {
    heard()
    buffer += chunk
    let i
    while ((i = buffer.indexOf('\n')) >= 0) {
      handleEvent(buffer.slice(0, i), push, run, thinking)
      buffer = buffer.slice(i + 1)
    }
  })
  proc.stderr?.on('data', (chunk) => (heard(), push(String(chunk).trim())))
  proc.on('error', (e) => {
    push(`Could not start Claude Code: ${e.message}. Is "claude" on your PATH?`)
    claudeEnded(run, -1)
  })
  proc.on('close', (code) => claudeEnded(run, code))
  return run
}

/** Claude Code exited: its slot goes to the next waiting work, and the request's audio joins the audio line. */
function claudeEnded(run: Run, code: number | null) {
  if (run.outcome) return
  run.proc = null
  run.exitCode = code
  const status = run.request ? tryRead<{ status?: string }>(requestFile(run.subject, run.request))?.status : 'done'
  run.outcome = code === 0 && status === 'done' ? 'done' : code === 0 && status === 'failed' ? 'failed' : 'stopped'
  if (run.stopping) run.log.push('■ Stopped')
  else if (code !== 0) run.log.push(`✗ Claude Code exited with code ${code}`)
  else if (run.outcome === 'stopped') run.log.push('✗ Claude Code finished without finishing the request')
  try {
    pump()
  } catch (e) {
    console.error(e)
  }
  queueAudio(run)
}

/**
 * Puts the audio this run's request asked for, plus any other finished request's missing audio (from a run in the
 * terminal, say), at the end of the audio line. The run ends when it's recorded.
 */
function queueAudio(run: Run) {
  const push = (line: string) => void run.log.push(line)
  const todo = audioWork(run)
  if (!todo.length) return end(run)
  if (state.audioKeys.size) push('Waiting for the audio of another request to finish…')
  for (const t of todo) state.audioKeys.add(t.key)
  run.audio = 'waiting'
  state.audio = state.audio
    .then(async () => {
      run.audio = 'recording'
      for (const t of todo) await recordAudio(t.subject, t.request, push)
    })
    .catch((e) => push(`✗ ${(e as Error).message}`))
    .finally(() => {
      for (const t of todo) state.audioKeys.delete(t.key)
      end(run)
    })
}

/** This run's request if it still needs its audio, then other finished requests that do and that no run holds. */
function audioWork(run: Run) {
  const todo: { key: string; subject: string; request: string }[] = []
  if (run.outcome === 'done' && run.request && needsAudio(run.subject, run.request)) todo.push({ key: run.key, subject: run.subject, request: run.request })
  for (const subject of listDirs(P.subjects))
    for (const name of listFiles(path.join(P.subjects, subject, 'requests'), '.json')) {
      const request = name.slice(0, -5)
      const key = `${subject}/${request}`
      if (!state.runs.has(key) && !state.audioKeys.has(key) && needsAudio(subject, request)) todo.push({ key, subject, request })
    }
  return todo
}

function needsAudio(subject: string, request: string) {
  const parsed = RequestSchema.safeParse(tryRead(requestFile(subject, request)))
  if (!parsed.success || parsed.data.status !== 'done' || parsed.data.audioDone) return false
  const r = parsed.data
  if (r.mode !== 'edit') return !!r.audio && (r.audio.lesson || r.audio.questions)
  const exam = ExamSchema.safeParse(tryRead(examFile(subject, r.exam)))
  return exam.success && changedAudio(subject, r.exam, exam.data).length > 0
}

function end(run: Run) {
  run.audio = undefined
  run.endedAt = new Date().toISOString()
  if (run.outcome === 'done') {
    run.log.push('✓ Finished')
    state.publishPending = true
  }
  // Keep the last 20 finished requests. Stopped runs stay until retried or dismissed, so they don't start again on
  // their own, and so do flag runs, so flags Claude couldn't fix don't start a run after every other run.
  const finished = [...state.runs.values()].filter((r) => r.endedAt && r.request && r.outcome !== 'stopped')
  for (const r of finished.slice(0, -20)) state.runs.delete(r.key)
  publishWhenDone()
}

/** Publishes once no run is going (Claude or audio) and nothing waits in the queue, then lets the queue go on. */
function publishWhenDone() {
  if (!state.publishPending || isPublishing() || [...state.runs.values()].some((r) => !r.endedAt) || waitingRequests().length) return
  state.publishPending = false
  publish(true)
    .catch((e) => console.warn(`Publishing after generation failed: ${(e as Error).message}`))
    .finally(() => {
      try {
        pump()
      } catch (e) {
        console.error(e)
      }
    })
}

/** The "Thinking…" line of the main agent's open thinking block: "Thought for …" when it ends, dropped if it was short. */
type Thinking = { index?: number; line?: number; since?: number }

function handleEvent(line: string, push: (s: string) => void, run: Run, thinking: Thinking) {
  const log = run.log
  if (!line.trim()) return
  let ev
  try {
    ev = JSON.parse(line)
  } catch {
    return push(line)
  }
  if (ev.type === 'stream_event') {
    // Partial messages, used only to show long silent thinking (high efforts can think for minutes).
    const e = ev.event ?? {}
    if (ev.parent_tool_use_id) return
    if (e.type === 'content_block_start' && e.content_block?.type === 'thinking') {
      push('Thinking…')
      Object.assign(thinking, { index: e.index, line: log.length - 1, since: Date.now() })
    } else if (e.type === 'content_block_stop' && e.index === thinking.index && thinking.line !== undefined) {
      const secs = Math.round((Date.now() - thinking.since!) / 1000)
      if (secs < 10) log.splice(thinking.line, 1)
      else log[thinking.line] = `Thought for ${secs >= 60 ? `${Math.floor(secs / 60)}m ${secs % 60}s` : `${secs}s`}`
      thinking.index = thinking.line = undefined
    }
    return
  }
  // Claude Code starts again after a background agent's notification: say so once.
  if (ev.type === 'system' && ev.subtype === 'init') {
    if (!log.some((l) => l.startsWith('Claude Code started'))) push(`Claude Code started (${ev.model ?? 'model'})`)
  }
  // A background agent (a reviewer, say) of the main agent: while it works, Claude may say nothing of its own.
  else if (ev.type === 'system' && ev.subtype === 'task_started' && ev.task_type === 'local_agent' && !ev.parent_task_id) {
    run.agents.set(ev.task_id, ev.description ?? 'a background agent')
    push(`Started a background agent: ${run.agents.get(ev.task_id)}`)
  } else if (ev.type === 'system' && ev.subtype === 'task_notification' && run.agents.has(ev.task_id)) {
    push(`Background agent ${ev.status === 'completed' ? 'finished' : ev.status}: ${run.agents.get(ev.task_id)}`)
    run.agents.delete(ev.task_id)
  } else if (ev.type === 'assistant') {
    for (const block of ev.message?.content ?? []) {
      if (block.type === 'text' && block.text?.trim()) push(block.text.trim())
      else if (block.type === 'tool_use') push(`→ ${describeTool(block.name, block.input ?? {})}`)
    }
  } else if (ev.type === 'user') {
    for (const block of ev.message?.content ?? [])
      if (block.type === 'tool_result' && block.is_error) {
        const text = typeof block.content === 'string' ? block.content : JSON.stringify(block.content)
        push(`  ⚠ ${text.slice(0, 400)}`)
      }
  } else if (ev.type === 'result') {
    const secs = Math.round((ev.duration_ms ?? 0) / 1000)
    const cost = typeof ev.total_cost_usd === 'number' ? ` · ≈ $${ev.total_cost_usd.toFixed(2)} at API rates` : ''
    push(`Done in ${Math.floor(secs / 60)}m ${secs % 60}s · ${ev.num_turns ?? '?'} turns${cost}`)
  }
}

function describeTool(name: string, input: Record<string, unknown>) {
  const rel = (p: unknown) => (typeof p === 'string' ? path.relative(P.root, p) || p : '')
  if (input.file_path) return `${name} ${rel(input.file_path)}`
  if (typeof input.command === 'string') return `${name}: ${input.command.slice(0, 160)}`
  if (input.pattern) return `${name} ${String(input.pattern)}`
  if (input.skill) return `${name} ${String(input.skill)}`
  if (input.description) return `${name}: ${String(input.description)}`
  return name
}

/**
 * Records the audio a finished request asked for (the New exam sheet's audio choice): lesson pages and quick checks,
 * and/or questions, for every exam the request made; after an edit, the audio the edit changed (or added). Marks the
 * request when done, so it runs once.
 */
async function recordAudio(subject: string, requestId: string, push: (line: string) => void) {
  const file = requestFile(subject, requestId)
  const request = RequestSchema.parse(readJson(file))
  if (request.status !== 'done' || request.audioDone) return
  const mark = (audioDone: true | string) => fs.existsSync(file) && writeJson(file, { ...readJson<object>(file), audioDone })
  if (request.mode === 'edit') return mark(await rerecordEdited(subject, request.exam, push))
  if (!request.audio) return
  const { lesson, questions, voice, speaker } = request.audio
  let outcome: true | string = true
  try {
    for (const id of request.result?.exams ?? []) {
      const exam = ExamSchema.parse(readJson(examFile(subject, id)))
      const jobs: AudioTarget[] = []
      if (lesson && exam.lesson)
        exam.lesson.pages.forEach((page, i) => {
          jobs.push({ kind: 'page', page: i })
          if (page.check) jobs.push({ kind: 'check', page: i })
        })
      if (questions) for (const q of exam.questions) jobs.push({ kind: 'question', id: q.id })
      for (const [i, job] of jobs.entries()) {
        push(`Recording audio for “${exam.title}”: ${i + 1} of ${jobs.length}`)
        await makeAudio(subject, id, exam, job, voice, speaker ?? null)
      }
    }
    push('✓ Audio recorded')
  } catch (e) {
    outcome = (e as Error).message
    push(`✗ Couldn't record the audio: ${outcome}`)
  }
  mark(outcome)
}

/** After an edit, re-records only the audio the edit changed (or added), with the voice it had. */
async function rerecordEdited(subject: string, id: string, push: (line: string) => void): Promise<true | string> {
  try {
    const exam = ExamSchema.parse(readJson(examFile(subject, id)))
    const jobs = changedAudio(subject, id, exam)
    for (const [i, job] of jobs.entries()) {
      push(`Re-recording the changed audio of “${exam.title}”: ${i + 1} of ${jobs.length}`)
      await makeAudio(subject, id, exam, job.target, job.voice, job.speaker)
    }
    if (jobs.length) push('✓ Audio updated')
    return true
  } catch (e) {
    push(`✗ Couldn't re-record the audio: ${(e as Error).message}`)
    return (e as Error).message
  }
}
