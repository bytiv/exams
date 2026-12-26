// Parses the small Markdown subset that lesson pages use (documented in .claude/skills/generate-exams/format.md):
// paragraphs, ### headings, - and 1. lists (one level of nesting), | tables |, > quotes. Inline **bold** and *italic*
// are left in the text for the renderer (src/components/Markdown.tsx).
//
// For listening, the text is also cut into segments, each read aloud and highlighted as one unit: a sentence,
// a line of a quote, a table row. Segments are numbered in reading order. The server (server/audio.ts) speaks
// them and the renderer marks them, both through this file, so the highlight always matches the voice.
// Voices are trained on whole sentences and clip lone words, so every segment is spoken as a sentence: it ends
// with a full stop. A table is read row by row, every cell after its column's name ("Device: Simile. Example: …"), so
// the names' own row is silent (an empty segment).
// Numbered list items are read with their number (أولًا، ثانيًا… in Arabic).

/** Inline Markdown pieces of a block, each tagged with its segment number; `br` = starts a new line. */
export type Text = { md: string; seg: number; br?: boolean }[]
export type List = { ordered: boolean; items: Item[] }
export type Item = { text: Text; children?: List }
export type Block =
  | { type: 'heading'; text: Text }
  | { type: 'paragraph'; text: Text }
  | { type: 'quote'; text: Text }
  | { type: 'list'; list: List }
  | { type: 'table'; head: Row | null; rows: Row[] }

/** A table row and its segment (-1 for an empty row, which isn't read). */
export type Row = { cells: string[]; seg: number }

/** What's spoken for one segment, and the pause after it in seconds. */
export type Segment = { text: string; pause: number }

type RawList = { ordered: boolean; items: RawItem[] }
type RawItem = { text: string; children?: RawList }
type RawBlock =
  | { type: 'heading' | 'paragraph' | 'quote'; text: string }
  | { type: 'list'; list: RawList }
  | { type: 'table'; head: string[] | null; rows: string[][] }

const HEADING = /^#{1,6}\s+(.*)$/
const QUOTE = /^\s*>\s?(.*)$/
const ITEM = /^(\s*)([-*•]|\d+[.)])\s+(.*)$/
const ROW = /^\s*\|.*\|\s*$/
const DIVIDER = /^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*(:?-{2,}:?\s*)?\|?\s*$/
/** **bold** and *italic*; splitting with it keeps each match at an odd index. */
export const INLINE = /(\*\*[^*\n]+?\*\*|\*[^*\s\n][^*\n]*?\*)/g

const startsBlock = (line: string) => HEADING.test(line) || QUOTE.test(line) || ITEM.test(line) || ROW.test(line)
const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())

export type Lang = 'ar' | 'en' | 'fr'
/** How tables are read: every cell with its column's name, or `plain`: the names once, then only the cells. */
export type TableReading = 'named' | 'plain'

/** Ordinal words for numbered Arabic lists, fully vowelled. */
const ORDINALS_AR = ['أَوَّلًا', 'ثَانِيًا', 'ثَالِثًا', 'رَابِعًا', 'خَامِسًا', 'سَادِسًا', 'سَابِعًا', 'ثَامِنًا', 'تَاسِعًا', 'عَاشِرًا']

export function parseMarkdown(source: string, firstSeg = 0, lang: Lang = 'en', tables: TableReading = 'named'): { blocks: Block[]; segments: Segment[] } {
  const segments: Segment[] = []
  const add = (md: string, pause: number) => {
    segments.push({ text: sentence(speech(md)), pause })
    return firstSeg + segments.length - 1
  }
  const comma = lang === 'ar' ? '،' : ','
  // Sentences inside a block get a short pause, the end of a block a longer one. `say` is spoken before the first.
  const text = (md: string, end: number, between = 0.3, say = ''): Text => {
    const parts = sentences(md)
    return parts.map((p, i) => {
      const seg = add(i === 0 && say ? `${say} ${p.text}` : p.text, i === parts.length - 1 ? end : between)
      return { md: p.text, br: p.br, seg }
    })
  }
  const number = (i: number) => (lang === 'ar' ? `${ORDINALS_AR[i] ?? i + 1}:` : `${i + 1}.`)
  const list = (l: RawList): List => ({
    ordered: l.ordered,
    items: l.items.map((item, i) => ({ text: text(item.text, 0.45, 0.3, l.ordered ? number(i) : ''), children: item.children && list(item.children) })),
  })
  const head = (cells: string[]): Row => {
    const filled = cells.map(speech).filter(Boolean)
    if (!filled.length) return { cells, seg: -1 }
    return { cells, seg: tables === 'named' ? add('', 0) : add(filled.join(`${comma} `), 0.6) }
  }
  const row = (cells: string[], names: string[] | null): Row => {
    const filled = cells.map((c, i) => ({ cell: speech(c), name: speech(names?.[i] ?? '') })).filter((c) => c.cell)
    if (!filled.length) return { cells, seg: -1 }
    if (names && tables === 'named') return { cells, seg: add(filled.map(({ name, cell }) => named(name, cell, comma)).join(' '), 0.55) }
    // No column names: one sentence with a pause after the first cell.
    const [first, ...rest] = filled.map((c) => c.cell)
    return { cells, seg: add(rest.length ? `${first}: ${rest.join(`${comma} `)}` : first, 0.55) }
  }
  const blocks = parseBlocks(source).map((b): Block => {
    if (b.type === 'list') return { type: 'list', list: list(b.list) }
    if (b.type === 'table') return { type: 'table', head: b.head && head(b.head), rows: b.rows.map((r) => row(r, b.head)) }
    return { type: b.type, text: text(b.text, 0.6, b.type === 'quote' ? 0.45 : 0.3) }
  })
  return { blocks, segments }
}

/**
 * A table cell with its column's name: "Device: Simile.". A name that ends in … runs on into the cell ("If his verse…"
 * gives "If his verse gives her pleasure,"), a question is followed by its answer, and a column without a name (the
 * row labels of a comparison) is just the cell.
 */
function named(name: string, cell: string, comma: string): string {
  if (/(…|\.{3})$/.test(name)) return `${name.replace(/\s*(…|\.{3})$/, '')} ${cell.replace(/[\s.:;,،؛]+$/, '')}${comma}`
  if (/[?؟!]$/.test(name)) return `${name} ${sentence(cell)}`
  const label = name.replace(/[\s.:;,،؛]+$/, '')
  return sentence(label ? `${label}: ${cell}` : cell)
}

/** A lesson page as it's read aloud: the title first, then the body. Quick checks are never read. */
export function pageSpeech(page: { title: string; body: string }, lang: Lang = 'en', tables: TableReading = 'named'): Segment[] {
  return [{ text: sentence(speech(page.title)), pause: 0.7 }, ...parseMarkdown(page.body, 1, lang, tables).segments]
}

/** Makes a piece read like a finished sentence: ends with . ! ? (a trailing : or , becomes a full stop). */
export function sentence(text: string): string {
  const t = text.replace(/[\s:;,،؛]+$/, '')
  return !t || /[.!?؟…]["'”’»)\]]*$/.test(t) ? t : `${t}.`
}

/** Identifies the spoken text of a page, so audio made from an older version of the lesson isn't used. */
export function speechHash(segments: Segment[]): string {
  let h = 0x811c9dc5
  for (const ch of segments.map((s) => s.text).join('\n')) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193) >>> 0
  return h.toString(16)
}

/** Plain text for the voice: no Markdown marks, "1603–1625" read as "1603 to 1625", dots as commas. */
export const speech = (md: string) =>
  md
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/\*([^*\s\n][^*\n]*?)\*/g, '$1')
    .replace(/(\d)\s*[–—-]\s*(\d)/g, '$1 to $2')
    .replace(/\s*[·•]\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim()

const END = /([.!?؟…]+["'”’»)\]]*)\s+/g
/** "Mr." or "e.g." or an initial don't end a sentence. */
const ABBREVIATION = /(?:^|\s)(?:[A-Z]|Mr|Mrs|Ms|Dr|St|vs|e\.g|i\.e)\.$/

/** Splits on sentence ends and line breaks, never inside **bold** or *italic*. `br` marks the first sentence of a later line. */
export function sentences(md: string): { text: string; br: boolean }[] {
  const out: { text: string; br: boolean }[] = []
  md.split('\n').forEach((line, n) => {
    let current = ''
    let br = n > 0
    const push = () => {
      if (current.trim()) out.push({ text: current.trim(), br })
      current = ''
      br = false
    }
    line.split(INLINE).forEach((part, i) => {
      if (i % 2) return void (current += part)
      let from = 0
      for (const m of part.matchAll(END)) {
        const end = m.index + m[1].length
        if (ABBREVIATION.test(current + part.slice(from, end))) continue
        current += part.slice(from, end)
        push()
        from = m.index + m[0].length
      }
      current += part.slice(from)
    })
    push()
  })
  return out
}

function parseBlocks(source: string): RawBlock[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const blocks: RawBlock[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }
    const heading = HEADING.exec(line)
    if (heading) {
      blocks.push({ type: 'heading', text: heading[1].trim() })
      i++
    } else if (QUOTE.test(line)) {
      const text: string[] = []
      while (i < lines.length && QUOTE.test(lines[i])) text.push(QUOTE.exec(lines[i++])![1])
      blocks.push({ type: 'quote', text: text.join('\n').trim() })
    } else if (ROW.test(line)) {
      const rows: string[][] = []
      let head: string[] | null = null
      while (i < lines.length && ROW.test(lines[i])) {
        if (DIVIDER.test(lines[i])) {
          if (rows.length === 1 && !head) head = rows.pop()!
        } else rows.push(cells(lines[i]))
        i++
      }
      blocks.push({ type: 'table', head, rows })
    } else if (ITEM.test(line)) {
      const [list, next] = parseList(lines, i)
      blocks.push({ type: 'list', list })
      i = next
    } else {
      const text: string[] = []
      while (i < lines.length && lines[i].trim() && !startsBlock(lines[i])) text.push(lines[i++].trim())
      blocks.push({ type: 'paragraph', text: text.join('\n') })
    }
  }
  return blocks
}

/** Items indented by two or more spaces nest under the item above; a single blank line doesn't end the list. */
function parseList(lines: string[], start: number): [RawList, number] {
  const list: RawList = { ordered: /\d/.test(ITEM.exec(lines[start])![2]), items: [] }
  let i = start
  while (i < lines.length) {
    const m = ITEM.exec(lines[i])
    if (m) {
      const item: RawItem = { text: m[3].trim() }
      const parent = list.items[list.items.length - 1]
      const nested = m[1].replace(/\t/g, '  ').length >= 2 && !!parent
      if (!nested && /\d/.test(m[2]) !== list.ordered) break // bullets → numbers starts a new list
      if (nested) {
        parent.children ??= { ordered: /\d/.test(m[2]), items: [] }
        parent.children.items.push(item)
      } else list.items.push(item)
      i++
    } else if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && list.items.length) {
      const parent = list.items[list.items.length - 1]
      const last = parent.children?.items[parent.children.items.length - 1] ?? parent
      last.text += `\n${lines[i].trim()}`
      i++
    } else if (!lines[i].trim() && ITEM.test(lines[i + 1] ?? '')) i++
    else break
  }
  return [list, i]
}
