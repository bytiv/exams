import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { CloudUpload, Flame, GraduationCap, Moon, Sun, Trash2, TriangleAlert } from 'lucide-react'
import { api, isLocal } from '../lib/api.ts'
import { useCatalog } from '../lib/data.tsx'
import { studyStats } from '../lib/progress.ts'
import { useUi } from './overlays.tsx'
import { Badge, Button, Spinner, cx } from './ui.tsx'

export default function Layout() {
  const { catalog, error } = useCatalog()
  useLocation() // re-render on navigation so the streak stays current
  const { streak } = studyStats()
  const [theme, setTheme] = useState(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'))

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    try {
      localStorage.setItem('exams:theme', next)
    } catch {
      // ignore
    }
    setTheme(next)
  }

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 border-b border-line/60 bg-bg/80 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-4">
          <Link to="/" className="flex items-center gap-2.5 font-bold tracking-tight">
            <span className="grid size-8 place-items-center rounded-[10px] bg-linear-to-br from-[#7c7cf8] to-[#4f46e5] text-white shadow-[0_6px_16px_-6px_#4f46e5]">
              <GraduationCap className="size-[18px]" />
            </span>
            Exams
          </Link>
          {isLocal && (
            <Badge tone="accent" className="hidden sm:inline-flex">
              Local
            </Badge>
          )}
          <nav className="ms-auto flex items-center gap-0.5">
            {streak > 0 && (
              <span
                className="me-1 flex items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--flame)_12%,var(--surface))] px-2.5 py-1 text-sm font-bold tabular-nums text-flame"
                title={`${streak}-day streak: you studied ${streak === 1 ? 'today' : `${streak} days in a row`}`}
              >
                <Flame className="size-4 fill-flame/25" /> {streak}
              </span>
            )}
            {isLocal && <PublishButton />}
            {isLocal && (
              <NavLink
                to="/trash"
                className={({ isActive }) =>
                  cx('flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-sm font-medium transition hover:bg-sunken', isActive ? 'text-ink' : 'text-muted')
                }
                aria-label="Trash"
              >
                <Trash2 className="size-4" /> <span className="hidden sm:inline">Trash</span>
              </NavLink>
            )}
            <button
              onClick={toggleTheme}
              className="rounded-xl p-2.5 text-muted transition hover:bg-sunken hover:text-ink active:scale-90"
              aria-label="Toggle dark mode"
            >
              {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
          </nav>
        </div>
      </header>

      {error && (
        <div className="mx-auto mt-4 max-w-5xl px-4">
          <div className="rounded-2xl bg-bad-soft px-4 py-3 text-sm text-bad">Couldn't load exams: {error}</div>
        </div>
      )}
      {isLocal && !!catalog?.problems.length && (
        <div className="mx-auto mt-4 max-w-5xl px-4">
          <details className="rounded-2xl bg-warn-soft px-4 py-3 text-sm">
            <summary className="flex cursor-pointer items-center gap-2 font-medium text-warn">
              <TriangleAlert className="size-4" />
              {catalog.problems.length} file(s) have errors and are hidden (publishing would fail)
            </summary>
            <ul className="mt-2 space-y-1 font-mono text-xs">
              {catalog.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </details>
        </div>
      )}

      <main className="mx-auto max-w-5xl px-4 pb-10 pt-5 sm:pt-8">
        <Outlet />
      </main>
    </div>
  )
}

/** Builds one page with every exam and pushes it to GitHub Pages (the gh-pages branch). */
function PublishButton() {
  const { confirm, toast } = useUi()
  const [busy, setBusy] = useState(false)
  const publish = async () => {
    const ok = await confirm({
      title: 'Publish to GitHub Pages?',
      message: 'Saves a snapshot, updates the page on GitHub Pages, and backs up everything on GitHub except your material, which never leaves this PC.',
      confirmLabel: 'Publish',
    })
    if (!ok) return
    setBusy(true)
    try {
      const { url } = await api.publish()
      toast('Published — the page updates in about a minute', url ? { action: { label: 'Open', run: () => window.open(url, '_blank') } } : undefined)
    } catch (e) {
      toast((e as Error).message, { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button size="sm" variant="ghost" onClick={publish} disabled={busy} title="Publish the exams to GitHub Pages" aria-label="Publish">
      {busy ? <Spinner /> : <CloudUpload className="size-4" />} <span className="hidden sm:inline">Publish</span>
    </Button>
  )
}
