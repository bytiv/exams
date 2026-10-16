// Where an exam's glossary terms appear in a text, so the app can underline them (src/components/Glossed.tsx) and the
// checker can tell when a term never appears. Matching takes whole words, ignores case and Arabic tashkeel, and
// takes English plurals in -s/-es. No lookbehind in the patterns: older iPhones can't run it.
import type { GlossaryEntry } from './schema.ts'

const TASHKEEL = /[ً-ٰٟـ]/g // harakat, dagger alef, tatweel
const ARABIC = /[؀-ۿ]/
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const patterns = new WeakMap<GlossaryEntry, RegExp>()

/** Finds the term or any of its forms as a whole word; group 1 is what comes before it. */
function pattern(entry: GlossaryEntry): RegExp {
  let re = patterns.get(entry)
  if (re) return re
  const alternatives = [entry.term, ...(entry.forms ?? [])]
    .map((form) => form.replace(TASHKEEL, '').trim())
    .filter(Boolean)
    .map((form) =>
      ARABIC.test(form)
        ? [...form].map((c) => (/\s/.test(c) ? '\\s+' : `${escape(c)}${TASHKEEL.source}*`)).join('')
        : `${form.split(/\s+/).map(escape).join('\\s+')}(?:e?s)?`,
    )
    .sort((a, b) => b.length - a.length)
  re = new RegExp(`(^|[^\\p{L}\\p{N}\\p{M}])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}])`, 'giu')
  patterns.set(entry, re)
  return re
}

/** A term found in a text: [start, end) and which glossary entry it is. */
export type Mention = { start: number; end: number; entry: number }

/** Where the glossary's terms appear in a text, in order; overlapping matches keep the longest. */
export function findTerms(text: string, glossary: GlossaryEntry[]): Mention[] {
  const found: Mention[] = []
  glossary.forEach((entry, i) => {
    for (const m of text.matchAll(pattern(entry))) {
      const start = (m.index ?? 0) + m[1].length
      found.push({ start, end: (m.index ?? 0) + m[0].length, entry: i })
    }
  })
  found.sort((a, b) => a.start - b.start || b.end - a.end)
  const out: Mention[] = []
  for (const f of found) if (!out.length || f.start >= out[out.length - 1].end) out.push(f)
  return out
}
