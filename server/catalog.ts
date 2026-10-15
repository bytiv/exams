import path from 'node:path'
import type { z } from 'zod'
import { structureIssues } from '../src/lib/checks.ts'
import { ExamSchema, SubjectSchema } from '../src/lib/schema.ts'
import type { Catalog, Exam, ExamSummary, SubjectSummary } from '../src/lib/schema.ts'
import { currentAudio } from './audio.ts'
import { P, listDirs, listFiles, readJson } from './paths.ts'

export type LoadedExam = { subject: string; id: string; file: string; exam: Exam }

const describe = (error: z.ZodError) =>
  error.issues
    .slice(0, 5)
    .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
    .join('; ')

/** Reads every subject and exam under content/subjects. Invalid files are skipped and listed in `problems`. */
export function loadContent(): { catalog: Catalog; exams: LoadedExam[] } {
  const subjects: SubjectSummary[] = []
  const exams: LoadedExam[] = []
  const problems: string[] = []
  const rel = (f: string) => path.relative(P.root, f)

  for (const slug of listDirs(P.subjects)) {
    const dir = path.join(P.subjects, slug)
    const subjectFile = path.join(dir, 'subject.json')
    let subject
    try {
      const parsed = SubjectSchema.safeParse(readJson(subjectFile))
      if (!parsed.success) {
        problems.push(`${rel(subjectFile)}: ${describe(parsed.error)}`)
        continue
      }
      subject = parsed.data
    } catch (e) {
      problems.push(`${rel(subjectFile)}: ${(e as Error).message}`)
      continue
    }

    const summaries: ExamSummary[] = []
    const examDir = path.join(dir, 'exams')
    for (const name of listFiles(examDir, '.json')) {
      const file = path.join(examDir, name)
      try {
        const parsed = ExamSchema.safeParse(readJson(file))
        if (!parsed.success) {
          problems.push(`${rel(file)}: ${describe(parsed.error)}`)
          continue
        }
        const exam = parsed.data
        const errors = structureIssues(exam).filter((i) => i.level === 'error')
        if (errors.length) {
          problems.push(`${rel(file)}: ${errors.map((i) => `${i.where}: ${i.message}`).join('; ')}`)
          continue
        }
        const id = name.slice(0, -'.json'.length)
        const audio = currentAudio(slug, id, exam)
        if (audio) exam.audio = audio
        exams.push({ subject: slug, id, file, exam })
        summaries.push({
          id,
          title: exam.title,
          icon: exam.icon,
          section: exam.section,
          lang: exam.lang,
          createdAt: exam.createdAt,
          kind: exam.kind ?? 'generated',
          questionCount: exam.questions.length,
          types: [...new Set(exam.questions.map((q) => q.type))],
          flagged: exam.questions.filter((q) => q.flag).length,
          request: exam.request,
          lesson: exam.lesson && { pages: exam.lesson.pages.length, part: exam.lesson.part, parts: exam.lesson.parts },
          audio: audio && { lesson: audio.pages.filter(Boolean).length, questions: Object.keys(audio.questions ?? {}).length },
        })
      } catch (e) {
        problems.push(`${rel(file)}: ${(e as Error).message}`)
      }
    }
    subjects.push({ ...subject, slug, exams: summaries })
  }
  return { catalog: { subjects, problems }, exams }
}
