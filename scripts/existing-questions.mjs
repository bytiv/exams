// Prints the existing questions a request must not repeat, one line each (cheap for Claude to read).
//   node scripts/existing-questions.mjs <subject> <requestId>
// The exams come from the request's "avoidExams" (chosen in the app). Missing = every exam in the subject.
import fs from 'node:fs'
import path from 'node:path'

const [subject, requestId] = process.argv.slice(2)
if (!subject || !requestId) {
  console.error('Usage: node scripts/existing-questions.mjs <subject> <requestId>')
  process.exit(1)
}
const dir = path.join(import.meta.dirname, '..', 'content', 'subjects', subject)
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
const examIds = fs.existsSync(path.join(dir, 'exams'))
  ? fs.readdirSync(path.join(dir, 'exams')).filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5))
  : []

const request = readJson(path.join(dir, 'requests', `${requestId}.json`))
const wanted = Array.isArray(request.avoidExams) ? request.avoidExams : examIds
if (!wanted.length) {
  console.log('No exams to avoid for this request: repeats are not checked.')
  process.exit(0)
}

console.log("Don't repeat these questions:")
for (const id of wanted) {
  if (!examIds.includes(id)) {
    console.log(`\n(${id} no longer exists, skipped)`)
    continue
  }
  const exam = readJson(path.join(dir, 'exams', `${id}.json`))
  console.log(`\n## ${exam.title} (${id})`)
  for (const q of exam.questions ?? []) console.log(`- ${String(q.question).replace(/\s+/g, ' ').trim()}`)
}
