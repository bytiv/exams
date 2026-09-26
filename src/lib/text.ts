// Arabic harakat, tanween, shadda, sukun, dagger alef, Quranic marks and tatweel.
const MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g

/** The text as it looks: no Arabic diacritics, single spaces. */
export const visible = (s: string) => s.replace(MARKS, '').replace(/\s+/g, ' ').trim()

export const visibleLength = (s: string) => visible(s).length

/** For comparing typed answers: ignores case, punctuation, diacritics and common Arabic spelling variants. */
export function normalize(s: string): string {
  return visible(s)
    .toLowerCase()
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\p{P}\p{S}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Latin-only slug for subject folders and URLs. */
export const slugify = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)
