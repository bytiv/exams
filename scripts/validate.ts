// Checks exam files.
//   npm run validate                 every exam
//   npm run validate -- <files...>   specific files
//   node scripts/validate.ts --hook  Claude Code PostToolUse hook (reads the tool call on stdin)
//
// Only real problems are errors: broken files and answers you could guess from the options.
// In hook mode errors go back to Claude to fix; if a file stops improving, the hook lets it go
// so a fix loop can't burn tokens.
import fs from 'node:fs'
import path from 'node:path'
import { qualityIssues, structureIssues, type Issue } from '../src/lib/checks.ts'
import { ExamSchema } from '../src/lib/schema.ts'
import { normalize } from '../src/lib/text.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const SUBJECTS = path.join(ROOT, 'content', 'subjects')
const EXAM_FILE = /content[\\/]subjects[\\/][^\\/]+[\\/]exams[\\/][^\\/]+\.json$/
const STALL_LIMIT = 2

function check(file: string): Issue[] {
  let raw: unknown
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (e) {
    return [{ level: 'error', where: 'file', message: `not valid JSON: ${(e as Error).message}` }]
  }
  const parsed = ExamSchema.safeParse(raw)
  if (!parsed.success)
    return parsed.error.issues.slice(0, 10).map((i) => ({ level: 'error', where: i.path.join('.') || 'exam', message: i.message }))
  const exam = parsed.data
  const issues = [...structureIssues(exam), ...qualityIssues(exam)]

  // Same question already in another exam of this subject (warning only).
  const dir = path.dirname(file)
  const seen = new Map<string, string>()
  for (const name of fs.readdirSync(dir)) {
    const other = path.join(dir, name)
    if (!name.endsWith('.json') || path.resolve(other) === path.resolve(file)) continue
    try {
      for (const q of (JSON.parse(fs.readFileSync(other, 'utf8')).questions ?? []) as { question?: string }[])
        if (q.question) seen.set(normalize(q.question), name)
    } catch {
      // other file broken: reported when it's checked itself
    }
  }
  for (const q of exam.questions) {
    const dup = seen.get(normalize(q.question))
    if (dup) issues.push({ level: 'warning', where: `q ${q.id}`, message: `same question as in ${dup}` })
  }
  return issues
}

const format = (i: Issue) => `  ${i.level === 'error' ? '✗' : '!'} ${i.where}: ${i.message}`

function allExamFiles() {
  if (!fs.existsSync(SUBJECTS)) return []
  return fs.readdirSync(SUBJECTS).flatMap((s) => {
    const dir = path.join(SUBJECTS, s, 'exams')
    return fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith('.json')).map((n) => path.join(dir, n)) : []
  })
}

function runHook() {
  let input: { tool_input?: { file_path?: string } } = {}
  try {
    input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}')
  } catch {
    process.exit(0)
  }
  const file = input.tool_input?.file_path
  if (!file || !EXAM_FILE.test(file) || !fs.existsSync(file)) process.exit(0)

  const errors = check(file).filter((i) => i.level === 'error')
  const key = path.relative(ROOT, file)
  const stateFile = path.join(ROOT, '.cache', 'validate-state.json')
  let state: Record<string, { errors: number; stalled: number }> = {}
  try {
    state = JSON.parse(fs.readFileSync(stateFile, 'utf8'))
  } catch {
    // first run
  }
  const prev = state[key]
  if (!errors.length) delete state[key]
  else {
    const stalled = prev && errors.length >= prev.errors ? prev.stalled + 1 : 0
    state[key] = { errors: errors.length, stalled }
  }
  fs.mkdirSync(path.dirname(stateFile), { recursive: true })
  fs.writeFileSync(stateFile, JSON.stringify(state))

  if (!errors.length) process.exit(0)
  if (state[key].stalled >= STALL_LIMIT) {
    delete state[key]
    fs.writeFileSync(stateFile, JSON.stringify(state))
    process.stderr.write(`${key}: not improving; stop fixing this file and note the remaining issue(s) in the request result.\n`)
    process.exit(2)
  }
  process.stderr.write(`Exam check failed for ${key}. Fix only these, then move on:\n${errors.map(format).join('\n')}\n`)
  process.exit(2)
}

function runCli(files: string[]) {
  const targets = files.length ? files.map((f) => path.resolve(f)) : allExamFiles()
  let errorCount = 0
  for (const file of targets) {
    const issues = check(file)
    const errors = issues.filter((i) => i.level === 'error').length
    errorCount += errors
    const rel = path.relative(ROOT, file)
    if (!issues.length) console.log(`✓ ${rel}`)
    else console.log(`${errors ? '✗' : '!'} ${rel}\n${issues.map(format).join('\n')}`)
  }
  console.log(`\n${targets.length} exam(s) checked, ${errorCount} error(s).`)
  process.exit(errorCount ? 1 : 0)
}

const args = process.argv.slice(2)
if (args.includes('--hook')) runHook()
else runCli(args)
