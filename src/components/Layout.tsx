import { useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router'
import { CloudUpload, Moon, Sun, Trash2, TriangleAlert } from 'lucide-react'
import { api, isLocal } from '../lib/api.ts'
import { useCatalog } from '../lib/data.tsx'
import { useUi } from './overlays.tsx'
import { Badge, Button, Spinner, cx } from './ui.tsx'

export default function Layout() {
  const { catalog, error } = useCatalog()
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
      <header className="sticky top-0 z-10 border-b border-line bg-bg/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4">
          <Link to="/" className="flex items-center gap-2 font-semibold">
            <span className="grid size-8 place-items-center rounded-lg bg-accent text-base text-white">📝</span>
            Exams
          </Link>
          {isLocal && (
            <Badge tone="accent" className="hidden sm:inline-flex">
              Local
            </Badge>
          )}
          <nav className="ms-auto flex items-center gap-1">
            {isLocal && <PublishButton />}
            {isLocal && (
              <NavLink
                to="/trash"
                className={({ isActive }) =>
                  cx(
                    'flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm hover:bg-sunken',
                    isActive ? 'text-ink' : 'text-muted',
                  )
                }
              >
                <Trash2 className="size-4" /> Trash
              </NavLink>
            )}
            <button
              onClick={toggleTheme}
              className="rounded-lg p-2 text-muted hover:bg-sunken hover:text-ink"
              aria-label="Toggle dark mode"
            >
              {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
          </nav>
        </div>
      </header>

      {error && (
        <div className="mx-auto mt-4 max-w-5xl px-4">
          <div className="rounded-xl bg-bad-soft px-4 py-3 text-sm text-bad">Couldn't load exams: {error}</div>
        </div>
      )}
      {isLocal && !!catalog?.problems.length && (
        <div className="mx-auto mt-4 max-w-5xl px-4">
          <details className="rounded-xl bg-warn-soft px-4 py-3 text-sm">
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

      <main className="mx-auto max-w-5xl px-4 py-6 sm:py-8">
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
    <Button size="sm" variant="ghost" onClick={publish} disabled={busy} title="Publish the exams to GitHub Pages">
      {busy ? <Spinner /> : <CloudUpload className="size-4" />} Publish
    </Button>
  )
}
