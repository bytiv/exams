// Hard words from an exam's glossary, underlined in the text: tapping one shows its definition in a small pop-up.
// Texts shown together (a lesson page, a question with its answer) underline each term once, where it first appears.
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { findTerms } from "../lib/glossary.ts";
import type { GlossaryEntry } from "../lib/schema.ts";

/** For texts shown together, in reading order: the terms each one underlines (each term only where it first appears). */
export function firstMentions(
  texts: string[],
  glossary: GlossaryEntry[] | undefined,
): Set<number>[] {
  const seen = new Set<number>();
  return texts.map((text) => {
    const mine = new Set<number>();
    if (glossary?.length)
      for (const m of findTerms(text, glossary))
        if (!seen.has(m.entry)) {
          seen.add(m.entry);
          mine.add(m.entry);
        }
    return mine;
  });
}

/** `text` with the terms in `only` underlined at their first mention; it takes them out of `only` as it goes. */
export function glossed(
  text: string,
  glossary: GlossaryEntry[] | undefined,
  only: Set<number> | undefined,
): ReactNode {
  if (!glossary?.length || !only?.size) return text;
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of findTerms(text, glossary)) {
    if (!only.has(m.entry)) continue;
    only.delete(m.entry);
    out.push(
      text.slice(at, m.start),
      <Term key={m.start} entry={glossary[m.entry]}>
        {text.slice(m.start, m.end)}
      </Term>,
    );
    at = m.end;
  }
  if (!out.length) return text;
  out.push(text.slice(at));
  return out;
}

type Scope = { glossary?: GlossaryEntry[]; marks: Map<string, Set<number>> };
const ScopeContext = createContext<Scope | null>(null);

/** Texts shown together (in reading order): each `<Glossed>` inside underlines the terms that first appear in it. */
export function GlossaryScope({
  glossary,
  texts,
  children,
}: {
  glossary?: GlossaryEntry[];
  texts: string[];
  children: ReactNode;
}) {
  const key = texts.join("\u0000");
  const scope = useMemo(() => {
    const sets = firstMentions(texts, glossary);
    return { glossary, marks: new Map(texts.map((t, i) => [t, sets[i]])) };
  }, [glossary, key]); // `key` stands for `texts` (a new array every render)
  return (
    <ScopeContext.Provider value={scope}>{children}</ScopeContext.Provider>
  );
}

/** A text inside a GlossaryScope, with the terms the scope picked for it underlined (plain text outside one). */
export function Glossed({ text }: { text: string }) {
  const scope = useContext(ScopeContext);
  const marks = scope?.marks.get(text);
  return <>{glossed(text, scope?.glossary, marks && new Set(marks))}</>;
}

/** An underlined term; tapping it opens its definition just below (or above, near the bottom of the screen). */
function Term({
  entry,
  children,
}: {
  entry: GlossaryEntry;
  children: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{
    top: number;
    left: number;
    width: number;
    above: boolean;
  } | null>(null);

  useEffect(() => {
    if (!box) return;
    const outside = (e: Event) =>
      !panel.current?.contains(e.target as Node) &&
      !ref.current?.contains(e.target as Node) &&
      setBox(null);
    const close = () => setBox(null);
    const escape = (e: KeyboardEvent) => e.key === "Escape" && setBox(null);
    document.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", escape);
    };
  }, [box]);

  const toggle = () => {
    if (box || !ref.current) return setBox(null);
    const r = ref.current.getBoundingClientRect();
    const width = Math.min(320, window.innerWidth - 32);
    const left = Math.min(
      Math.max(16, r.left + r.width / 2 - width / 2),
      window.innerWidth - 16 - width,
    );
    const above = r.bottom + 170 > window.innerHeight && r.top > 170;
    setBox({ top: above ? r.top - 8 : r.bottom + 8, left, width, above });
  };

  return (
    <>
      <span
        ref={ref}
        role="button"
        tabIndex={0}
        // Not a tap on the sentence behind it (which reads it aloud).
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
        onKeyDown={(e) =>
          (e.key === "Enter" || e.key === " ") && (e.preventDefault(), toggle())
        }
        className="cursor-help underline decoration-accent/60 decoration-dotted decoration-2 underline-offset-[5px] transition hover:decoration-accent"
      >
        {children}
      </span>
      {box &&
        createPortal(
          <div
            ref={panel}
            role="dialog"
            aria-label={entry.term}
            className="fixed z-50"
            style={{
              top: box.top,
              left: box.left,
              width: box.width,
              transform: box.above ? "translateY(-100%)" : undefined,
            }}
          >
            <div
              dir="auto"
              className="animate-rise rounded-2xl border border-line bg-surface p-3.5 text-start text-sm leading-relaxed text-ink shadow-lift"
            >
              <div className="font-semibold">{entry.term}</div>
              <div className="mt-0.5 text-muted">{entry.definition}</div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
