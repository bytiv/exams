// Runs Claude Code headless (`claude -p /generate-exams`, Opus or Sonnet) for the Generate button and keeps a readable log.
import { spawn, type ChildProcess } from 'node:child_process'
import path from 'node:path'
import { ExamSchema, RequestSchema } from '../src/lib/schema.ts'
import { changedAudio, makeAudio, type AudioTarget } from './audio.ts'
import { HttpError, P, listDirs, listFiles, readJson, writeJson } from './paths.ts'

type Run = {
  proc: ChildProcess
  target?: string
  log: string[]
  startedAt: string
  endedAt?: string
  exitCode?: number | null
}

let run: Run | null = null

export function generateStatus() {
  if (!run) return { running: false, log: [] as string[] }
  const { target, log, startedAt, endedAt, exitCode } = run
  return { running: !endedAt, target, startedAt, endedAt, exitCode, log: log.slice(-400) }
}

export const MODELS = ['opus', 'sonnet']
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max']

/** target: "<subject>/<requestId>" to run one request; omit to run everything pending. Model aliases follow the latest Opus/Sonnet. */
export function startGenerate(target?: string, effort = 'high', model = 'opus') {
  if (run && !run.endedAt) throw new HttpError(409, 'Generation is already running')
  if (!MODELS.includes(model)) throw new HttpError(400, `Unknown model "${model}"`)
  if (!EFFORTS.includes(effort)) throw new HttpError(400, `Unknown effort "${effort}"`)
  const prompt = target ? `/generate-exams ${target}` : '/generate-exams'
  const proc = spawn(
    'claude',
    ['-p', prompt, '--model', model, '--effort', effort, '--permission-mode', 'acceptEdits', '--output-format', 'stream-json', '--verbose', '--include-partial-messages'],
    { cwd: P.root, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] },
  )
  const current: Run = { proc, target, log: [`$ claude -p "${prompt}" --model ${model} --effort ${effort}`], startedAt: new Date().toISOString() }
  run = current
  const push = (line: string) => line && current.log.push(line)
  const end = (code: number | null) => {
    if (current.endedAt) return
    current.endedAt = new Date().toISOString()
    current.exitCode = code
    push(code === 0 ? '✓ Finished' : `✗ Claude Code exited with code ${code}`)
  }

  let buffer = ''
  const thinking: Thinking = {}
  proc.stdout?.on('data', (chunk) => {
    buffer += chunk
    let i
    while ((i = buffer.indexOf('\n')) >= 0) {
      handleEvent(buffer.slice(0, i), push, current.log, thinking)
      buffer = buffer.slice(i + 1)
    }
  })
  proc.stderr?.on('data', (chunk) => push(String(chunk).trim()))
  proc.on('error', (e) => {
    push(`Could not start Claude Code: ${e.message}. Is "claude" on your PATH?`)
    end(-1)
  })
  proc.on('close', (code) => {
    if (code !== 0) return end(code)
    // The run stays "running" while the requested audio is recorded, so the app shows the progress.
    recordRequestedAudio(push).finally(() => end(code))
  })
}

export function stopGenerate() {
  if (run && !run.endedAt) run.proc.kill('SIGTERM')
}

/** The "Thinking…" line of the main agent's open thinking block: "Thought for …" when it ends, dropped if it was short. */
type Thinking = { index?: number; line?: number; since?: number }

function handleEvent(line: string, push: (s: string) => void, log: string[], thinking: Thinking) {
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
  if (ev.type === 'system' && ev.subtype === 'init') push(`Claude Code started (${ev.model ?? 'model'})`)
  else if (ev.type === 'assistant') {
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
 * Records the audio that finished requests asked for (the New exam sheet's audio choice): lesson pages and quick
 * checks, and/or questions, for every exam the request made. Marks each request when done, so it runs once.
 */
export async function recordRequestedAudio(push: (line: string) => void) {
  for (const subject of listDirs(P.subjects)) {
    const dir = path.join(P.subjects, subject, 'requests')
    for (const name of listFiles(dir, '.json')) {
      const file = path.join(dir, name)
      const parsed = RequestSchema.safeParse(readJson(file))
      if (!parsed.success) continue
      const request = parsed.data
      if (request.status !== 'done' || request.audioDone) continue
      if (request.mode === 'edit') {
        writeJson(file, { ...readJson<object>(file), audioDone: await rerecordEdited(subject, request.exam, push) })
        continue
      }
      if (!request.audio) continue
      const { lesson, questions, voice, speaker } = request.audio
      let outcome: true | string = true
      try {
        for (const id of request.result?.exams ?? []) {
          const exam = ExamSchema.parse(readJson(path.join(P.subjects, subject, 'exams', `${id}.json`)))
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
      writeJson(file, { ...readJson<object>(file), audioDone: outcome })
    }
  }
}

/** After an edit, re-records only the audio the edit changed (or added), with the voice it had. */
async function rerecordEdited(subject: string, id: string, push: (line: string) => void): Promise<true | string> {
  try {
    const exam = ExamSchema.parse(readJson(path.join(P.subjects, subject, 'exams', `${id}.json`)))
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
