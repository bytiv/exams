// Short, varied lines for answers. Praise names what went well (recall, reasoning), not the person;
// the lines for misses keep you going. Picked per question so a line doesn't change on re-render.

const RIGHT = [
  'Exactly right.',
  'Nailed it.',
  'Spot on.',
  'Sharp recall.',
  'Well reasoned.',
  'That’s the one.',
  'You know this.',
  'Clean answer.',
  'Correct, nicely done.',
  'Right on target.',
]

const PARTLY = ['Almost there.', 'Close, nearly all of it.', 'Partly right, good start.']

const MISSED = [
  'Not quite. Here’s the key idea.',
  'Good try. This one’s worth a second look.',
  'Missed it, and that’s how it sticks.',
  'Not this time. Read why below.',
  'Close call. Let’s fix it now.',
  'Tricky one. Now you’ll remember it.',
]

/** Lines for a run of correct answers, shown at 3, 5, 10… in a row. */
export function streakLine(n: number): string | null {
  if (n === 3) return '3 in a row'
  if (n === 5) return '5 in a row. On fire!'
  if (n === 10) return '10 in a row. Unstoppable!'
  if (n > 10 && n % 5 === 0) return `${n} in a row!`
  return null
}

const hash = (s: string) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7)

export function praiseFor(id: string, points: number): string {
  const list = points >= 1 ? RIGHT : points > 0 ? PARTLY : MISSED
  return list[Math.abs(hash(id)) % list.length]
}
