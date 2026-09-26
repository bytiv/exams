// Grades typed answers by closeness, not exact match.
// Similarity is the better of (a) character similarity of the whole answer and (b) how many words match
// (each word may have small typos). Case, punctuation, Arabic diacritics and ة/ه, أ/ا, ى/ي are ignored.
import { normalize } from './text.ts'

export const THRESHOLDS = { correct: 0.8, close: 0.6 }

const words = (s: string) =>
  normalize(s)
    .split(' ')
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.startsWith('ال') ? w.slice(2) : w))
    .filter((w) => w !== 'the' && w !== 'a' && w !== 'an')

/** Edit distance counting insertions, deletions, substitutions and swapped neighbours as one edit each. */
function distance(a: string, b: string): number {
  if (!a.length) return b.length
  if (!b.length) return a.length
  let before = new Array<number>(b.length + 1).fill(0)
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  let cur = new Array<number>(b.length + 1).fill(0)
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], before[j - 2] + 1)
    }
    ;[before, prev, cur] = [prev, cur, before]
  }
  return prev[b.length]
}

const charSimilarity = (a: string, b: string) => (a === b ? 1 : 1 - distance(a, b) / Math.max(a.length, b.length))

function wordSimilarity(a: string[], b: string[]): number {
  const used = new Array<boolean>(b.length).fill(false)
  let matched = 0
  for (const w of a) {
    let best = -1
    let bestScore = 0
    b.forEach((v, j) => {
      if (used[j]) return
      const s = charSimilarity(w, v)
      if (s > bestScore) [best, bestScore] = [j, s]
    })
    if (best >= 0 && bestScore >= 0.75) {
      used[best] = true
      matched++
    }
  }
  return (2 * matched) / (a.length + b.length)
}

export function similarity(input: string, expected: string): number {
  const a = words(input)
  const b = words(expected)
  if (!a.length || !b.length) return 0
  return Math.max(charSimilarity(a.join(' '), b.join(' ')), wordSimilarity(a, b))
}

export type BlankGrade = { similarity: number; points: number; closest: string }

export function gradeBlank(input: string, accepted: string | string[]): BlankGrade {
  const options = Array.isArray(accepted) ? accepted : [accepted]
  let best = { similarity: 0, closest: options[0] }
  for (const option of options) {
    const s = similarity(input, option)
    if (s > best.similarity) best = { similarity: s, closest: option }
  }
  const points = best.similarity >= THRESHOLDS.correct ? 1 : best.similarity >= THRESHOLDS.close ? 0.5 : 0
  return { ...best, points }
}

export function gradeFill(values: string[], answers: (string | string[])[]) {
  const blanks = answers.map((accepted, i) => gradeBlank(values[i] ?? '', accepted))
  return { blanks, points: blanks.reduce((sum, b) => sum + b.points, 0) / blanks.length }
}
