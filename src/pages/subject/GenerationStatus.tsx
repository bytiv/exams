import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useUi } from '../../components/overlays.tsx'
import { Button, Card, Spinner, cx } from '../../components/ui.tsx'
import { api, type GenerateStatus, type RequestItem } from '../../lib/api.ts'
import { useCatalog } from '../../lib/data.tsx'
import type { SubjectSummary } from '../../lib/schema.ts'

/** Shows only when something is happening: generating, waiting, or failed. */
export default function GenerationStatus({ subject, refreshKey }: { subject: SubjectSummary; refreshKey: number }) {
  const { version } = useCatalog()
  const { confirm, toast } = useUi()
  const [status, setStatus] = useState<GenerateStatus | null>(null)
  const [requests, setRequests] = useState<RequestItem[]>([])
  const [details, setDetails] = useState(false)
  const slug = subject.slug
  const fail = (e: Error) => toast(e.message, { tone: 'error' })

  useEffect(() => {
    api.requests(slug).then(setRequests).catch(() => {})
  }, [slug, version])
  useEffect(() => {
    api.generateStatus().then(setStatus).catch(() => {})
  }, [refreshKey])
  useEffect(() => {
    if (!status?.running) return
    const timer = setTimeout(() => api.generateStatus().then(setStatus).catch(() => {}), 1500)
    return () => clearTimeout(timer)
  }, [status])

  const wasRunning = useRef(false)
  useEffect(() => {
    if (wasRunning.current && !status?.running && status?.exitCode === 0) {
      // Say what the run did: an edit shows Claude's summary of its changes.
      api.requests(slug).then(
        (list) => {
          const edits = list.filter((r) => r.mode === 'edit' && r.completedAt && status.startedAt && r.completedAt >= status.startedAt.slice(0, 19))
          if (!edits.length) return toast('Done — new exams are in the list')
          for (const r of edits) toast(r.status === 'done' ? `Edited: ${r.result?.notes ?? 'done'}` : `Couldn't edit: ${r.result?.notes ?? 'see the details'}`, { tone: r.status === 'done' ? 'info' : 'error' })
        },
        () => toast('Done'),
      )
    }
    wasRunning.current = !!status?.running
  }, [status?.running, status?.exitCode, status?.startedAt, slug, toast])

  const start = () => api.generate().then(setStatus).catch(fail)
  const pending = requests.filter((r) => r.status === 'pending')
  const failed = requests.filter((r) => r.status === 'failed')
  const running = !!status?.running
  const crashed = !running && status?.exitCode != null && status.exitCode !== 0
  const lastLine = [...(status?.log ?? [])].reverse().find((l) => l.trim() && !l.startsWith('$') && !l.startsWith('→'))

  if (!running && !pending.length && !failed.length && !crashed) return null

  return (
    <Card className={cx('animate-rise space-y-3 p-4 sm:p-5', running && 'border-accent/40 bg-[linear-gradient(110deg,var(--surface)_40%,var(--accent-soft)_50%,var(--surface)_60%)] bg-[length:250%_100%] animate-[sweep_2.4s_linear_infinite]')}>
      {running ? (
        <Row
          title={
            <span className="flex items-center gap-2">
              <Spinner className="text-accent" /> Claude is working on your exams…
            </span>
          }
          subtitle={lastLine}
        >
          <Button size="sm" variant="ghost" onClick={() => setDetails(!details)}>
            Details
          </Button>
          <Button size="sm" onClick={() => api.stopGenerate().catch(fail)}>
            Stop
          </Button>
        </Row>
      ) : pending.length ? (
        <Row
          title={`${pending.length} request${pending.length === 1 ? '' : 's'} waiting${pending.every((r) => r.mode === 'edit') ? ' (edits)' : ''}`}
          subtitle="Generate now, or run /generate-exams in Claude Code."
        >
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              if (!(await confirm({ title: 'Discard the waiting requests?', confirmLabel: 'Discard', danger: true }))) return
              for (const r of pending) await api.deleteRequest(slug, r.id).catch(fail)
            }}
          >
            Discard
          </Button>
          <Button size="sm" variant="primary" onClick={start}>
            Generate
          </Button>
        </Row>
      ) : crashed ? (
        <Row title="Claude Code stopped before finishing" subtitle={lastLine}>
          <Button size="sm" variant="ghost" onClick={() => setDetails(!details)}>
            Details
          </Button>
        </Row>
      ) : null}

      {failed.map((r) => (
        <Row key={r.id} title={r.mode === 'edit' ? "Couldn't edit an exam" : "Couldn't generate an exam"} subtitle={r.result?.notes ?? 'No reason given.'}>
          <Button size="sm" variant="ghost" onClick={() => api.deleteRequest(slug, r.id).catch(fail)}>
            Dismiss
          </Button>
          <Button size="sm" onClick={() => api.retryRequest(slug, r.id).then(start).catch(fail)}>
            Retry
          </Button>
        </Row>
      ))}

      {details && !!status?.log.length && (
        <pre dir="auto" className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-2xl bg-[#0d1017] p-4 font-mono text-xs leading-relaxed text-[#c9d1e0]">
          {status.log.join('\n')}
        </pre>
      )}
    </Card>
  )
}

function Row({ title, subtitle, children }: { title: ReactNode; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="min-w-0 flex-1">
        <div className="font-medium">{title}</div>
        {subtitle && (
          <div dir="auto" className="truncate text-left text-xs text-muted">
            {subtitle}
          </div>
        )}
      </div>
      {children}
    </div>
  )
}
