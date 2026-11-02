// Checks on a parsed exam. Structure checks run everywhere (the build fails on them);
// quality checks run in scripts/validate.ts after Claude writes an exam.
// Quality checks are deliberately light: they only catch answers you could guess from the options.
import { pageSpeech, sentences } from './markdown.ts'
import { findTerms } from './glossary.ts'
import type { Exam, LessonCheck, Question } from './schema.ts'
import { normalize, visible, visibleLength } from './text.ts'

export type Issue = { level: 'error' | 'warning'; where: string; message: string }

export const BLANK = /_{3,}/g
export const countBlanks = (s: string) => (s.match(BLANK) ?? []).length

export const LIMITS = {
  /** A correct option this many times longer than every wrong one (and BLATANT_CHARS longer) is a giveaway. */
  blatantRatio: 1.5,
  blatantChars: 10,
  /** The correct option may be the longest in at most this share of an exam's MCQs (chance is 25%). */
  longestShare: 0.4,
  minQuestionsForShare: 8,
}

export function structureIssues(exam: Exam): Issue[] {
  const issues: Issue[] = []
  const ids = new Set<string>()
  for (const q of exam.questions) {
    const where = `q ${q.id}`
    if (ids.has(q.id)) issues.push({ level: 'error', where, message: 'duplicate question id' })
    ids.add(q.id)
    issues.push(...answerIssues(q, where))
  }
  const lesson = exam.lesson
  if (lesson) {
    if ((lesson.part === undefined) !== (lesson.parts === undefined))
      issues.push({ level: 'error', where: 'lesson', message: 'set both part and parts (a series), or neither' })
    else if (lesson.part && lesson.parts && lesson.part > lesson.parts)
      issues.push({ level: 'error', where: 'lesson', message: `part ${lesson.part} is more than parts (${lesson.parts})` })
    lesson.pages.forEach((page, i) => {
      if (page.check) issues.push(...answerIssues(page.check, `lesson page ${i + 1} check`))
      if (page.spoken) {
        const shown = pageSpeech(page).length
        const spoken = pageSpeech(page.spoken).length
        if (shown !== spoken)
          issues.push({
            level: 'error',
            where: `lesson page ${i + 1} spoken`,
            message: `${spoken} sentence(s) but the page has ${shown}; keep the same sentences, punctuation and Markdown, only add tashkeel`,
          })
      }
    })
  }
  return issues
}

/** Answers that can't work: out-of-range MCQ answer, identical options, blanks that don't match the answers. */
function answerIssues(q: Question | LessonCheck, where: string): Issue[] {
  const issues: Issue[] = []
  if (q.type === 'mcq') {
    if (q.correctAnswer >= q.options.length)
      issues.push({ level: 'error', where, message: `correctAnswer ${q.correctAnswer} is out of range (${q.options.length} options)` })
    // Raw text, not `visible`: Arabic grammar options can differ only in their diacritics.
    const seen = q.options.map((o) => o.replace(/\s+/g, ' ').trim().toLowerCase())
    if (new Set(seen).size !== seen.length) issues.push({ level: 'error', where, message: 'two options are identical' })
  }
  if (q.type === 'fill') {
    const n = countBlanks(q.question)
    if (n === 0) issues.push({ level: 'error', where, message: 'fill question has no ___ blank' })
    else if (n !== q.answers.length) issues.push({ level: 'error', where, message: `${n} blank(s) but ${q.answers.length} answer(s)` })
    if (q.hints && q.hints.length !== n) issues.push({ level: 'error', where, message: `${n} blank(s) but ${q.hints.length} hint(s)` })
  }
  // The vowelled copy the voice reads must line up with what's shown.
  if (q.spoken) {
    if (q.type === 'mcq' && q.spoken.options && q.spoken.options.length !== q.options.length)
      issues.push({ level: 'error', where, message: `spoken has ${q.spoken.options.length} option(s) but the question has ${q.options.length}` })
    if (countBlanks(q.spoken.question) !== countBlanks(q.question)) issues.push({ level: 'error', where, message: 'spoken question has a different number of ___ blanks' })
    // What's read after answering is highlighted sentence by sentence, so it must split into the same sentences.
    const sameSentences = (what: string, shown: string | undefined, spoken: string | undefined) => {
      const [a, b] = [shown, spoken].map((t) => (t ? sentences(t).length : 0))
      if (shown && spoken && a !== b)
        issues.push({ level: 'error', where, message: `spoken ${what} has ${b} sentence(s) but the shown one has ${a}; keep the same sentences and punctuation, only add tashkeel` })
    }
    sameSentences('explanation', q.explanation, q.spoken.explanation)
    if (q.type === 'written') {
      sameSentences('model answer', q.modelAnswer, q.spoken.modelAnswer)
      q.keyPoints?.forEach((p, i) => sameSentences(`key point ${i + 1}`, p, q.spoken?.keyPoints?.[i]))
    }
  }
  return issues
}

const POSITIONAL =
  /\b(all|none|both) of (the )?(above|these|them)\b|\bboth [a-d] and [a-d]\b|جميع ما سبق|كل ما سبق|لا شيء مما سبق|جميع ما ذكر|كل ما ذكر|لا شيء مما ذكر|كلا الإجابتين/i
const ABSOLUTE = /\b(only|always|never)\b|فقط|دائما|أبدا|مطلقا/i

export function qualityIssues(exam: Exam): Issue[] {
  const issues: Issue[] = []
  const mcqs = exam.questions.filter((q) => q.type === 'mcq')

  // The Arabic voice needs full tashkeel to pronounce correctly, so Arabic lesson pages, quick checks and
  // questions carry a fully vowelled copy for it.
  if (exam.lang === 'ar') {
    const vowelled = (q: Question | LessonCheck, where: string) => {
      if (!q.spoken) issues.push({ level: 'error', where, message: 'Arabic questions need "spoken": the question (and options) with full tashkeel (see format.md)' })
      else if (q.type === 'mcq' && !q.spoken.options) issues.push({ level: 'error', where, message: '"spoken" needs the options too' })
      else if (q.explanation && !q.spoken.explanation) issues.push({ level: 'error', where, message: '"spoken" needs the explanation too' })
      else if (q.type === 'written' && !q.spoken.modelAnswer) issues.push({ level: 'error', where, message: '"spoken" needs the model answer too' })
      else if (q.type === 'written' && q.keyPoints?.length && q.spoken.keyPoints?.length !== q.keyPoints.length)
        issues.push({ level: 'error', where, message: '"spoken" needs the key points too, one for each' })
    }
    exam.lesson?.pages.forEach((page, i) => {
      if (!page.spoken)
        issues.push({ level: 'error', where: `lesson page ${i + 1}`, message: 'Arabic lesson pages need "spoken": the same title and body with full tashkeel (see format.md)' })
      if (page.check) vowelled(page.check, `lesson page ${i + 1} check`)
    })
    for (const q of exam.questions) vowelled(q, `q ${q.id}`)
  }

  const positional = (options: string[], where: string) =>
    options.some((o) => POSITIONAL.test(visible(o))) &&
    issues.push({ level: 'error', where, message: 'uses an "all/none of the above"-style option; options are shuffled, so replace it' })
  for (const q of mcqs) positional(q.options, `q ${q.id}`)
  exam.lesson?.pages.forEach((page, i) => page.check?.type === 'mcq' && positional(page.check.options, `lesson page ${i + 1} check`))

  // Glossary: every exam has one, each term once, and each term appears somewhere (or it's never underlined).
  if (!exam.glossary?.length) issues.push({ level: 'warning', where: 'exam', message: 'no glossary (see "Glossary" in format.md)' })
  else {
    const texts = examTexts(exam)
    const terms = new Set<string>()
    for (const g of exam.glossary) {
      if (terms.has(normalize(g.term))) issues.push({ level: 'error', where: 'glossary', message: `"${g.term}" is listed twice` })
      terms.add(normalize(g.term))
      if (!texts.some((t) => findTerms(t, [g]).length))
        issues.push({ level: 'warning', where: 'glossary', message: `"${g.term}" never appears in the lesson or questions, so it's never underlined (add the form that appears to "forms")` })
    }
  }

  // Every blank gets a clue, and a clue must not contain its answer.
  for (const q of exam.questions) {
    if (q.type !== 'fill') continue
    if (!q.hints?.length) {
      issues.push({ level: 'warning', where: `q ${q.id}`, message: 'no hints (one clue per blank, see format.md)' })
      continue
    }
    q.hints.forEach((hint, i) => {
      const accepted = q.answers[i] === undefined ? [] : [q.answers[i]].flat()
      const words = ` ${normalize(hint)} `
      const given = accepted.find((a) => normalize(a) && words.includes(` ${normalize(a)} `))
      if (given) issues.push({ level: 'error', where: `q ${q.id}`, message: `hint ${i + 1} gives away the answer ("${given}")` })
    })
  }

  // Copied exams are the professor's wording and imported ones are old data: leave their lengths alone.
  if (exam.kind === 'copied' || exam.kind === 'imported') return issues

  const longest: { id: string; margin: number }[] = []
  for (const q of mcqs) {
    const lens = q.options.map(visibleLength)
    const correct = lens[q.correctAnswer]
    const maxWrong = Math.max(...lens.filter((_, i) => i !== q.correctAnswer))
    if (correct <= maxWrong) continue
    longest.push({ id: q.id, margin: correct - maxWrong })
    if (correct >= maxWrong * LIMITS.blatantRatio && correct - maxWrong >= LIMITS.blatantChars)
      issues.push({
        level: 'error',
        where: `q ${q.id}`,
        message: `correct option is much longer than the others (${correct} vs at most ${maxWrong} characters); shorten it or make a wrong option longer`,
      })
  }
  if (mcqs.length >= LIMITS.minQuestionsForShare) {
    const allowed = Math.floor(mcqs.length * LIMITS.longestShare)
    if (longest.length > allowed) {
      const need = longest.length - allowed
      const candidates = [...longest].sort((a, b) => b.margin - a.margin).slice(0, need + 2).map((x) => x.id)
      issues.push({
        level: 'error',
        where: 'exam',
        message: `correct option is the longest in ${longest.length}/${mcqs.length} questions (max ${allowed}); rebalance at least ${need} of: ${candidates.join(', ')}`,
      })
    }
  }

  let absWrong = 0
  let absRight = 0
  for (const q of mcqs)
    q.options.forEach((o, i) => {
      if (ABSOLUTE.test(visible(o))) i === q.correctAnswer ? absRight++ : absWrong++
    })
  if (absWrong >= 3 && absRight === 0)
    issues.push({ level: 'warning', where: 'exam', message: `"only/always/never/فقط" appear in ${absWrong} wrong options and no correct one` })

  for (const q of exam.questions)
    if (!q.explanation?.trim()) issues.push({ level: 'warning', where: `q ${q.id}`, message: 'no explanation' })

  return issues
}

/** Every text a student reads in the exam: the lesson (with its quick checks) and the questions. */
function examTexts(exam: Exam): string[] {
  const ofQuestion = (q: Question | LessonCheck) => [
    q.question,
    q.explanation ?? '',
    ...(q.type === 'mcq' ? q.options : []),
    ...(q.type === 'written' ? [q.modelAnswer, ...(q.keyPoints ?? [])] : []),
  ]
  return [...(exam.lesson?.pages.flatMap((p) => [p.title, p.body, ...(p.check ? ofQuestion(p.check) : [])]) ?? []), ...exam.questions.flatMap(ofQuestion)]
}
