// Renders lesson Markdown (parsed by src/lib/markdown.ts) as React elements, so text from a lesson can never inject HTML.
// Each sentence is a segment: while the lesson is read aloud the current one is highlighted, and tapping one jumps there.
import { Fragment, type ReactNode } from 'react'
import { INLINE, parseMarkdown, type List, type Row, type Text } from '../lib/markdown.ts'
import { cx } from './ui.tsx'

/** The segment being read (null when not playing) and what to do when one is tapped (only when there's audio). */
export type Listening = { active: number | null; onSeek?: (seg: number) => void }

function inline(text: string): ReactNode {
  return text.split(INLINE).map((part, i) =>
    i % 2 === 0 ? (
      <Fragment key={i}>{part}</Fragment>
    ) : part.startsWith('**') ? (
      <strong key={i} className="font-semibold text-ink">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <em key={i}>{part.slice(1, -1)}</em>
    ),
  )
}

/** One segment of text: highlighted while it's read, and a tap target when there's audio. */
export function Seg({ n, listening, children }: { n: number; listening?: Listening; children: ReactNode }) {
  const on = listening?.active === n
  const seek = listening?.onSeek
  return (
    <span
      data-seg={n}
      onClick={seek && (() => seek(n))}
      className={cx(
        'rounded-md transition-colors duration-300 [box-decoration-break:clone]',
        on && 'bg-accent/18 shadow-[0_0_0_3px_color-mix(in_oklab,var(--accent)_18%,transparent)]',
        seek && !on && 'cursor-pointer hover:bg-accent/8',
      )}
    >
      {children}
    </span>
  )
}

/** A table row, read as one sentence: highlighted while read, and a tap target when there's audio. */
function RowView({ row, listening, header, first }: { row: Row; listening?: Listening; header?: boolean; first?: boolean }) {
  const on = row.seg >= 0 && listening?.active === row.seg
  const seek = row.seg >= 0 ? listening?.onSeek : undefined
  const Cell = header ? 'th' : 'td'
  return (
    <tr
      data-seg={row.seg >= 0 ? row.seg : undefined}
      onClick={seek && (() => seek(row.seg))}
      className={cx(
        'transition-colors duration-300',
        !header && !first && 'border-t border-line',
        on && 'bg-accent/18',
        seek && !on && 'cursor-pointer hover:bg-accent/8',
      )}
    >
      {row.cells.map((cell, j) => (
        <Cell key={j} className={cx('px-3.5 py-2.5 text-start', header ? 'font-semibold text-ink' : 'align-top')}>
          {inline(cell)}
        </Cell>
      ))}
    </tr>
  )
}

function TextView({ text, listening }: { text: Text; listening?: Listening }) {
  return text.map((run, i) => (
    <Fragment key={run.seg}>
      {i > 0 && (run.br ? '\n' : ' ')}
      <Seg n={run.seg} listening={listening}>
        {inline(run.md)}
      </Seg>
    </Fragment>
  ))
}

function ListView({ list, nested, listening }: { list: List; nested?: boolean; listening?: Listening }) {
  const Tag = list.ordered ? 'ol' : 'ul'
  return (
    <Tag className={cx('space-y-1.5 ps-6', list.ordered ? 'list-decimal' : 'list-disc', nested ? 'mt-1.5' : '', 'marker:text-accent')}>
      {list.items.map((item, i) => (
        <li key={i} className="whitespace-pre-line ps-1">
          <TextView text={item.text} listening={listening} />
          {item.children && <ListView list={item.children} nested listening={listening} />}
        </li>
      ))}
    </Tag>
  )
}

/** Renders a page body; `firstSeg` continues the numbering after the page title (segment 0). */
export default function Markdown({ text, className, firstSeg = 0, listening }: { text: string; className?: string; firstSeg?: number; listening?: Listening }) {
  return (
    <div className={cx('md space-y-4', className)}>
      {parseMarkdown(text, firstSeg).blocks.map((block, i) => {
        switch (block.type) {
          case 'heading':
            return (
              <h3 key={i} className="pt-1 text-lg font-semibold text-ink">
                <TextView text={block.text} listening={listening} />
              </h3>
            )
          case 'paragraph':
            return (
              <p key={i} className="whitespace-pre-line">
                <TextView text={block.text} listening={listening} />
              </p>
            )
          case 'quote':
            return (
              <blockquote key={i} className="whitespace-pre-line rounded-e-2xl border-s-4 border-accent bg-accent-soft/60 px-4 py-3 text-ink">
                <TextView text={block.text} listening={listening} />
              </blockquote>
            )
          case 'list':
            return <ListView key={i} list={block.list} listening={listening} />
          case 'table':
            return (
              <div key={i} className="overflow-x-auto rounded-2xl border border-line">
                <table className="w-full border-collapse text-start text-[0.95em]">
                  {block.head && (
                    <thead className="bg-sunken">
                      <RowView row={block.head} listening={listening} header />
                    </thead>
                  )}
                  <tbody>
                    {block.rows.map((row, r) => (
                      <RowView key={r} row={row} listening={listening} first={r === 0 && !block.head} />
                    ))}
                  </tbody>
                </table>
              </div>
            )
        }
      })}
    </div>
  )
}
