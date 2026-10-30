// The data format for subjects, exams and generation requests.
// Shared by the app, the dev server (server/) and scripts/validate.ts.
// The generate-exams skill documents the same format in .claude/skills/generate-exams/format.md.
import { z } from 'zod'

export const LANGS = ['ar', 'en', 'fr'] as const
export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const
export const QUESTION_TYPES = ['mcq', 'tf', 'fill', 'written'] as const
export const LESSON_LENGTHS = ['brief', 'medium', 'detailed'] as const
/** How long written questions' model answers are (rules.md says what each means). */
export const ANSWER_LENGTHS = ['short', 'medium', 'long'] as const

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
  /** Set from the app when a question looks wrong; the next generation run fixes it. */
  flag: z.object({ reason: z.string(), at: z.string() }).optional(),
  /**
   * What the voice reads instead of the question, options, explanation (and model answer and key points): for Arabic, the same text with full tashkeel.
   * Never shown (only through "View tashkeel" locally).
   */
  spoken: z
    .object({ question: text, options: z.array(text).optional(), explanation: text.optional(), modelAnswer: text.optional(), keyPoints: z.array(text).optional() })
    .optional(),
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
  /** A clue for each blank, shown on request; it points to the answer without giving it away. */
  hints: z.array(text).optional(),
})

export const WrittenSchema = z.object({
  ...questionBase,
  type: z.literal('written'),
  modelAnswer: text,
  keyPoints: z.array(text).optional(),
})

export const QuestionSchema = z.discriminatedUnion('type', [McqSchema, TfSchema, FillSchema, WrittenSchema])

/** A quick check on a lesson page: answered right there, never scored. */
export const LessonCheckSchema = z.discriminatedUnion('type', [McqSchema.omit({ id: true }), TfSchema.omit({ id: true })])

export const LessonPageSchema = z.object({
  title: text,
  /** Markdown: paragraphs, ### subheadings, - and 1. lists, | tables |, > quotes, **bold**, *italic*. */
  body: text,
  check: LessonCheckSchema.optional(),
  /**
   * What the voice reads instead of title/body: for Arabic, the same text with full tashkeel on every word.
   * Same sentences in the same order, so highlighting matches. Never shown (only through "View tashkeel" locally).
   */
  spoken: z.object({ title: text, body: text }).optional(),
})

/** One recording made by server/audio.ts (a lesson page, a quick check or a question): the MP3, and where each segment starts and ends, in seconds. */
export const AudioClipSchema = z.object({
  file: text,
  voice: text,
  speaker: z.string().nullable().optional(),
  duration: z.number(),
  starts: z.array(z.number()),
  /** End of the speech in each segment (before the pause). Older lesson pages don't have it. */
  ends: z.array(z.number()).optional(),
  /** speechHash of the text it was made from; audio for an older version of the text isn't used. */
  hash: text,
  createdAt: isoDate,
})

/** content/subjects/<s>/audio/<exam>/audio.json: lesson pages and quick checks by page (null = none), questions by id. */
export const ExamAudioSchema = z.object({
  pages: z.array(AudioClipSchema.nullable()).default([]),
  checks: z.array(AudioClipSchema.nullable()).optional(),
  questions: z.record(z.string(), AudioClipSchema).optional(),
})

/** Read before the exam. Lessons from one request with several exams form a series: part `part` of `parts`. */
export const LessonSchema = z.object({
  part: z.number().int().min(1).optional(),
  parts: z.number().int().min(2).optional(),
  pages: z.array(LessonPageSchema).min(1),
})

/** A word or term a student may not know, explained in the exam's context; the app underlines it (never read aloud). */
export const GlossaryEntrySchema = z.object({
  term: text,
  /** Other forms of the term in the text to underline too (inflections, with or without ال). */
  forms: z.array(text).optional(),
  definition: text,
})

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
  lesson: LessonSchema.optional(),
  questions: z.array(QuestionSchema).min(1),
  /** Hard words and terms in the lesson and questions, with their definitions. */
  glossary: z.array(GlossaryEntrySchema).optional(),
  /** Attached by the server from the audio folder (never written in exam files). */
  audio: ExamAudioSchema.optional(),
})

export const SubjectSchema = z.object({
  name: text,
  icon: z.string().optional(),
  color: z.string().optional(),
  lang: z.enum(LANGS),
  sections: z.array(text),
  createdAt: z.string().optional(),
})

/** What every request has; `notes` is free text from the user. */
const requestBase = {
  status: z.enum(['pending', 'done', 'failed']),
  notes: z.string(),
  createdAt: isoDate,
  completedAt: z.string().optional(),
  result: z.object({ exams: z.array(z.string()), notes: z.string().optional() }).optional(),
  /** For the app, not Claude: after the exams are written it records this audio with this voice (server/generate.ts). */
  audio: z.object({ lesson: z.boolean(), questions: z.boolean(), voice: text, speaker: z.string().nullable().optional() }).optional(),
  /** Set by the app once the requested (or, after an edit, the changed) audio is recorded, or failed: the reason. */
  audioDone: z.union([z.literal(true), z.string()]).optional(),
  /** For the app: the Claude Code model and effort picked for this request, used when its turn in the queue comes. */
  model: z.enum(['opus', 'sonnet']).optional(),
  effort: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).optional(),
}

/** New exams from material (generate), or a real exam copied from photos (copy). `material`: folders or `<folder>/<file>`. */
export const GenerateRequestSchema = z.object({
  ...requestBase,
  mode: z.enum(['generate', 'copy']),
  material: z.array(z.string()).min(1),
  section: text,
  exams: z.number().int().min(1).max(20),
  questionsPerExam: z.number().int().min(1).max(100),
  difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']),
  language: z.enum(LANGS),
  explanationLanguage: z.enum(['same', ...LANGS]),
  types: z.array(z.enum(QUESTION_TYPES)).min(1),
  scope: z.enum(['split', 'full']),
  copyFormat: z.enum(['original', 'mcq']),
  /** Write a lesson with each exam, at this length. Missing = no lesson. */
  lesson: z.enum(LESSON_LENGTHS).optional(),
  /** How long written questions' model answers are. Missing = medium. */
  answerLength: z.enum(ANSWER_LENGTHS).optional(),
  /** A word range for every model answer, chosen in the app instead of `answerLength`. */
  answerWords: z
    .object({ min: z.number().int().min(1).max(2000), max: z.number().int().min(1).max(2000) })
    .refine((w) => w.min <= w.max, 'min must not be more than max')
    .optional(),
  /** Ids of existing exams whose questions must not be repeated. Missing = every exam in the subject. */
  avoidExams: z.array(z.string()).optional(),
})

/** A change to an existing exam (`exam` is its id): `notes` says what to change; `material` is what it was made from. */
export const EditRequestSchema = z.object({
  ...requestBase,
  mode: z.literal('edit'),
  exam: text,
  material: z.array(z.string()),
})

export const RequestSchema = z.union([GenerateRequestSchema, EditRequestSchema])

export type Lang = (typeof LANGS)[number]
export type QuestionType = (typeof QUESTION_TYPES)[number]
export type Mcq = z.infer<typeof McqSchema>
export type Tf = z.infer<typeof TfSchema>
export type Fill = z.infer<typeof FillSchema>
export type Written = z.infer<typeof WrittenSchema>
export type Question = z.infer<typeof QuestionSchema>
export type LessonCheck = z.infer<typeof LessonCheckSchema>
export type LessonPage = z.infer<typeof LessonPageSchema>
export type Lesson = z.infer<typeof LessonSchema>
export type LessonLength = (typeof LESSON_LENGTHS)[number]
export type AnswerLength = (typeof ANSWER_LENGTHS)[number]
export type AudioClip = z.infer<typeof AudioClipSchema>
export type ExamAudio = z.infer<typeof ExamAudioSchema>
/** A voice on the local voice server (GET /api/voices there). */
export type Voice = { id: string; language: string; label: string; speakers: string[] }
export type Exam = z.infer<typeof ExamSchema>
export type GlossaryEntry = z.infer<typeof GlossaryEntrySchema>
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
  lesson?: { pages: number; part?: number; parts?: number }
  /** How many lesson pages and questions can be listened to (none in the published page until audio is hosted). */
  audio?: { lesson: number; questions: number }
}

export type SubjectSummary = Subject & { slug: string; exams: ExamSummary[] }

export type Catalog = { subjects: SubjectSummary[]; problems: string[] }
