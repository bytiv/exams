import type { AnswerLength, LessonLength, QuestionType } from './schema.ts'

/** Subject colors, deep enough for white text on buttons (vivid tints come from mixing them lighter). */
export const COLORS: Record<string, string> = {
  indigo: '#4f46e5',
  violet: '#7c3aed',
  sky: '#0369a1',
  teal: '#0f766e',
  emerald: '#047857',
  amber: '#b45309',
  orange: '#c2410c',
  rose: '#e11d48',
  slate: '#475569',
}

export const accentOf = (color?: string) =>
  (color && COLORS[color]) || (color?.startsWith('#') ? color : COLORS.indigo)

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`
  return formatDate(iso)
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`
}

export const percent = (points: number, total: number) => (total ? Math.round((points / total) * 100) : 0)

/** 12, 12.5 — no long decimals for half points. */
export const formatPoints = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''))

export const TYPE_LABELS: Record<QuestionType, string> = {
  mcq: 'Multiple choice',
  tf: 'True / False',
  fill: 'Fill in the blank',
  written: 'Written',
}

export const LESSON_LABELS: Record<LessonLength, string> = {
  brief: 'Brief recap',
  medium: 'Medium',
  detailed: 'Detailed',
}

export const LESSON_HINTS: Record<LessonLength, string> = {
  brief: 'Every point the exam needs, said once, as short as the material allows. Good for a quick recap.',
  medium: 'Each point with a short explanation of why or how, and the best example from the material.',
  detailed: 'The whole material in depth, with fuller explanations, examples and how the ideas connect.',
}

export const ANSWER_LABELS: Record<AnswerLength, string> = { short: 'Short', medium: 'Medium', long: 'Long' }

export const ANSWER_HINTS: Record<AnswerLength, string> = {
  short: 'Only the key points, in 2–3 sentences.',
  medium: 'What a good student writes in the exam: about 60 words for a short note, 120 for an essay.',
  long: 'A full, detailed answer: about 120 words for a short note, 250 for an essay.',
}
