import type { QuestionType } from './schema.ts'

export const COLORS: Record<string, string> = {
  indigo: '#6366f1',
  violet: '#8b5cf6',
  sky: '#0ea5e9',
  teal: '#14b8a6',
  emerald: '#10b981',
  amber: '#f59e0b',
  orange: '#f97316',
  rose: '#f43f5e',
  slate: '#64748b',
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
