import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { useUi } from '../../components/overlays.tsx'
import { Button, Card, Spinner, cx } from '../../components/ui.tsx'
import { api, type GenerateRun, type GenerateStatus, type RequestItem } from '../../lib/api.ts'
import { useCatalog } from '../../lib/data.tsx'
import type { SubjectSummary } from '../../lib/schema.ts'

/** Shows only when something is happening in this subject: runs, requests in the queue, or ones that failed or stopped. */
export default function GenerationStatus({ subject, refreshKey }: { subject: SubjectSummary; refreshKey: number }) {
  const { version } = useCatalog()
  const { confirm, toast } = useUi()
  const [status, setStatus] = useState<GenerateStatus | null>(null)
  const [requests, setRequests] = useState<RequestItem[]>([])
  const [details, setDetails] = useState<string | null>(null)
  const slug = subject.slug
  const fail = (e: Error) => toast(e.message, { tone: 'error' })
  const refresh = () => api.generateStatus().then(setStatus).catch(() => {})

  useEffect(() => {
    api.requests(slug).then(setRequests).catch(() => {})
  }, [slug, version])
  // Also when content changes: a request saved elsewhere (Edit with Claude) starts a run this card should show.
  useEffect(() => {
    api.generateStatus().then(setStatus).catch(() => {})
  }, [refreshKey, version])
  useEffect(() => {
    if (!status?.runs.some((r) => !r.endedAt) && !status?.publish.running) return
    const timer = setTimeout(() => api.generateStatus().then(setStatus).catch(() => {}), 1500)
    return () => clearTimeout(timer)
  }, [status])

  // Say how each of this subject's runs went when Claude finishes: an edit shows Claude's summary of its changes.
  const seen = useRef(new Map<string, GenerateRun['outcome']>())
  useEffect(() => {
    if (!status) return
    const finished = status.runs.filter((r) => r.subject === slug && r.outcome && r.outcome !== 'stopped' && seen.current.has(r.key) && !seen.current.get(r.key))
    for (const r of status.runs) seen.current.set(r.key, r.outcome)
    if (!finished.length) return
    api.requests(slug).then(
      (list) => {
        for (const run of finished) {
          const r = list.find((x) => x.id === run.request)
          if (!run.request) toast('Fixed the flagged questions')
          else if (r?.mode === 'edit')
            toast(r.status === 'done' ? `Edited: ${r.result?.notes ?? 'done'}` : `Couldn't edit: ${r.result?.notes ?? 'see the details'}`, { tone: r.status === 'done' ? 'info' : 'error' })
          else if (r?.status === 'done') toast(`Done — ${run.label}`)
        }
      },
      () => {},
    )
  }, [status, slug, toast])

  // Publishing on its own after generation: say when it's done (a failure stays on the card until dismissed).
  const [dismissed, setDismissed] = useState<string | null>(null)
  const wasPublishing = useRef(false)
  useEffect(() => {
    const p = status?.publish
    if (!p) return
    if (wasPublishing.current && !p.running && p.last?.auto && p.last.ok)
      toast('Published — your phone gets the new exams in about a minute', p.last.url ? { action: { label: 'Open', run: () => window.open(p.last?.url, '_blank') } } : undefined)
    wasPublishing.current = p.running
  }, [status?.publish, toast])

  const runs = status?.runs ?? []
  const going = runs.filter((r) => !r.outcome).length // Claude runs in every subject, the ones that take a slot
  const working = runs.filter((r) => r.subject === slug && !r.endedAt)
  const queue = status?.queue ?? []
  const queued = queue.filter((q) => q.subject === slug)
  const failed = requests.filter((r) => r.status === 'failed')
  const stopped = runs.filter((r) => r.subject === slug && r.outcome === 'stopped' && !failed.some((f) => f.id === r.request))

  const publishing = !!status?.publish.running
  const lastPublish = status?.publish.last
  const publishFailed = !status?.publish.running && lastPublish?.auto && !lastPublish.ok && dismissed !== lastPublish.at ? lastPublish : null

  if (!working.length && !queued.length && !stopped.length && !failed.length && !publishing && !publishFailed) return null

  const start = () => api.generate().then(setStatus).catch(fail)
  const toggle = (key: string) => setDetails((d) => (d === key ? null : key))
  const lastLine = (run: GenerateRun) => [...run.log].reverse().find((l) => l.trim() && !l.startsWith('$') && !l.startsWith('→'))
  const remove = async (request: string) => {
    if (!(await confirm({ title: 'Remove this request from the queue?', confirmLabel: 'Remove', danger: true }))) return
    await api.deleteRequest(slug, request).then(refresh).catch(fail)
  }
  const discardWaiting = async () => {
    if (!(await confirm({ title: 'Discard the waiting requests?', confirmLabel: 'Discard', danger: true }))) return
    for (const q of queued) await api.deleteRequest(slug, q.request).catch(fail)
    refresh()
  }

  return (
    <Card
      className={cx(
        'animate-rise space-y-3 p-4 sm:p-5',
        (working.length > 0 || publishing) && 'border-accent/40 bg-[linear-gradient(110deg,var(--surface)_40%,var(--accent-soft)_50%,var(--surface)_60%)] bg-[length:250%_100%] animate-[sweep_2.4s_linear_infinite]',
      )}
    >
      {working.map((run) => (
        <Fragment key={run.key}>
          <Row
            title={
              <span className="flex items-center gap-2">
                <Spinner className="shrink-0 text-accent" />
                <span dir="auto" className="truncate">
                  {run.label}
                </span>
              </span>
            }
            subtitle={lastLine(run)}
          >
            <Button size="sm" variant="ghost" onClick={() => toggle(run.key)}>
              Details
            </Button>
            {!run.outcome && (
              <Button size="sm" onClick={() => api.stopGenerate(run.key).then(refresh).catch(fail)}>
                Stop
              </Button>
            )}
          </Row>
          {details === run.key && <Log lines={run.log} />}
        </Fragment>
      ))}

      {queued.length > 0 &&
        (going === 0 ? (
          // Nothing is running, so nothing starts these on its own (after the dev server restarted, say).
          <Row
            title={`${queued.length} request${queued.length === 1 ? '' : 's'} waiting`}
            subtitle="Generate now, or run /generate-exams in Claude Code."
          >
            <Button size="sm" variant="ghost" onClick={discardWaiting}>
              Discard
            </Button>
            <Button size="sm" variant="primary" onClick={start}>
              Generate
            </Button>
          </Row>
        ) : (
          queued.map((q) => (
            <Row key={q.key} title={`In queue: ${q.label}`} subtitle={`#${queue.indexOf(q) + 1} in line · ${going} of ${status?.max ?? 3} running`}>
              <Button size="sm" variant="ghost" onClick={() => remove(q.request)}>
                Remove
              </Button>
            </Row>
          ))
        ))}

      {stopped.map((run) => (
        <Fragment key={run.key}>
          <Row title={`Stopped before finishing: ${run.label}`} subtitle={lastLine(run)}>
            <Button size="sm" variant="ghost" onClick={() => toggle(run.key)}>
              Details
            </Button>
            <Button size="sm" variant="ghost" onClick={() => (run.request ? api.deleteRequest(slug, run.request) : api.stopGenerate(run.key)).then(refresh).catch(fail)}>
              {run.request ? 'Discard' : 'Dismiss'}
            </Button>
            <Button size="sm" onClick={() => api.generate({ retry: run.key }).then(setStatus).catch(fail)}>
              Retry
            </Button>
          </Row>
          {details === run.key && <Log lines={run.log} />}
        </Fragment>
      ))}

      {publishing && (
        <Row
          title={
            <span className="flex items-center gap-2">
              <Spinner className="shrink-0 text-accent" /> Publishing to your phone…
            </span>
          }
          subtitle="Uploading the audio, then the exams. Anything queued starts right after."
        />
      )}

      {publishFailed && (
        <Row title="Couldn't publish automatically" subtitle={publishFailed.message?.split('\n').pop()}>
          <Button size="sm" variant="ghost" onClick={() => setDismissed(publishFailed.at)}>
            Dismiss
          </Button>
          <Button
            size="sm"
            onClick={() => {
              api.publish().then(
                () => (refresh(), toast('Published — your phone gets the new exams in about a minute')),
                (e: Error) => (refresh(), fail(e)),
              )
              setTimeout(refresh, 300) // shows "Publishing…" while it runs
            }}
          >
            Try again
          </Button>
        </Row>
      )}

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

function Log({ lines }: { lines: string[] }) {
  return (
    <pre dir="auto" className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-2xl bg-[#0d1017] p-4 font-mono text-xs leading-relaxed text-[#c9d1e0]">
      {lines.join('\n')}
    </pre>
  )
}
