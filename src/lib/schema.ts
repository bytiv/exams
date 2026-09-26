// The data format for subjects, exams and generation requests.
// Shared by the app, the dev server (server/) and scripts/validate.ts.
// The generate-exams skill documents the same format in .claude/skills/generate-exams/format.md.
import { z } from 'zod'

export const LANGS = ['ar', 'en'] as const
export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const
export const QUESTION_TYPES = ['mcq', 'tf', 'fill', 'written'] as const

const text = z.string().trim().min(1)
const isoDate = z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'must be an ISO date')

const questionBase = {
  id: text,
  question: text,
  category: z.string().optional(),
  topic: z.string().optional(),
  difficulty: z.enum(DIFFICULTIES).optional(),
  explanation: z.string().optional(),
  source: z.string().optional(),
  /** Set on copied exams when the answer wasn't in the photo and Claude solved it. */
  answerBy: z.literal('claude').optional(),
  /** Set from the app when a question looks wrong; the next generation run fixes it. */
  flag: z.object({ reason: z.string(), at: z.string() }).optional(),
}

export const McqSchema = z.object({
  ...questionBase,
  type: z.literal('mcq'),
  options: z.array(text).min(2).max(6),
  correctAnswer: z.number().int().min(0),
})

export const TfSchema = z.object({
  ...questionBase,
  type: z.literal('tf'),
  answer: z.boolean(),
})

/** Blanks are written as ___ in the question; one entry per blank, an array lists accepted alternatives. */
export const FillSchema = z.object({
  ...questionBase,
  type: z.literal('fill'),
  answers: z.array(z.union([text, z.array(text).min(1)])).min(1),
})

export const WrittenSchema = z.object({
  ...questionBase,
  type: z.literal('written'),
  modelAnswer: text,
  keyPoints: z.array(text).optional(),
})

export const QuestionSchema = z.discriminatedUnion('type', [McqSchema, TfSchema, FillSchema, WrittenSchema])

export const ExamSchema = z.object({
  title: text,
  icon: z.string().optional(),
  section: text,
  lang: z.enum(LANGS),
  createdAt: isoDate,
  /** generated (default) | copied from exam photos | imported from the old app */
  kind: z.enum(['generated', 'copied', 'imported']).optional(),
  request: z.string().optional(),
  description: z.string().optional(),
  questions: z.array(QuestionSchema).min(1),
})

export const SubjectSchema = z.object({
  name: text,
  icon: z.string().optional(),
  color: z.string().optional(),
  lang: z.enum(LANGS),
  sections: z.array(text),
  createdAt: z.string().optional(),
})

export const RequestSchema = z.object({
  status: z.enum(['pending', 'done', 'failed']),
  mode: z.enum(['generate', 'copy']),
  material: z.array(z.string()).min(1),
  section: text,
  exams: z.number().int().min(1).max(20),
  questionsPerExam: z.number().int().min(1).max(100),
  difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']),
  language: z.enum(LANGS),
  explanationLanguage: z.enum(['same', 'ar', 'en']),
  types: z.array(z.enum(QUESTION_TYPES)).min(1),
  scope: z.enum(['split', 'full']),
  copyFormat: z.enum(['original', 'mcq']),
  /** Ids of existing exams whose questions must not be repeated. Missing = every exam in the subject. */
  avoidExams: z.array(z.string()).optional(),
  notes: z.string(),
  createdAt: isoDate,
  completedAt: z.string().optional(),
  result: z.object({ exams: z.array(z.string()), notes: z.string().optional() }).optional(),
})

export type Lang = (typeof LANGS)[number]
export type QuestionType = (typeof QUESTION_TYPES)[number]
export type Mcq = z.infer<typeof McqSchema>
export type Tf = z.infer<typeof TfSchema>
export type Fill = z.infer<typeof FillSchema>
export type Written = z.infer<typeof WrittenSchema>
export type Question = z.infer<typeof QuestionSchema>
export type Exam = z.infer<typeof ExamSchema>
export type Subject = z.infer<typeof SubjectSchema>
export type ExamRequest = z.infer<typeof RequestSchema>

// What the app gets in /data/catalog.json (built by server/catalog.ts).
export type ExamSummary = {
  id: string
  title: string
  icon?: string
  section: string
  lang: Lang
  createdAt: string
  kind: 'generated' | 'copied' | 'imported'
  questionCount: number
  types: QuestionType[]
  flagged: number
  request?: string
}

export type SubjectSummary = Subject & { slug: string; exams: ExamSummary[] }

export type Catalog = { subjects: SubjectSummary[]; problems: string[] }
