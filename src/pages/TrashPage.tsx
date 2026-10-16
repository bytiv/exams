import { useCallback, useEffect, useState } from 'react'
import { FileText, Folder, FolderOpen, History, NotebookPen, RotateCcw, Trash2, type LucideIcon } from 'lucide-react'
import { useUi } from '../components/overlays.tsx'
import { Button, Card, Empty, Spinner } from '../components/ui.tsx'
import { api, type TrashItem } from '../lib/api.ts'
import { useCatalog } from '../lib/data.tsx'
import { timeAgo } from '../lib/format.ts'

const KINDS: Record<TrashItem['kind'], { label: string; icon: LucideIcon }> = {
  subject: { label: 'Subject', icon: FolderOpen },
  exam: { label: 'Exam', icon: NotebookPen },
  batch: { label: 'Material batch', icon: Folder },
  file: { label: 'File', icon: FileText },
  request: { label: 'Request', icon: FileText },
  version: { label: 'Exam before an edit · restoring undoes the edit', icon: History },
}

export default function TrashPage() {
  const { version } = useCatalog()
  const { confirm, toast } = useUi()
  const [items, setItems] = useState<TrashItem[] | null>(null)
  const fail = useCallback((e: Error) => toast(e.message, { tone: 'error' }), [toast])
  const load = useCallback(() => api.trash().then(setItems).catch(fail), [fail])

  useEffect(() => {
    load()
  }, [load, version])

  const restore = (item: TrashItem) =>
    api
      .restore(item.id)
      .then(() => toast(`Restored “${item.label}”`))
      .catch(fail)
      .finally(load)

  const purge = async (item: TrashItem) => {
    if (!(await confirm({ title: `Delete “${item.label}” forever?`, message: 'This removes the files from your disk.', confirmLabel: 'Delete forever', danger: true })))
      return
    api.purge(item.id).catch(fail).finally(load)
  }

  const emptyTrash = async () => {
    if (!items?.length) return
    if (!(await confirm({ title: 'Empty the trash?', message: `${items.length} item(s) will be removed from your disk for good.`, confirmLabel: 'Empty trash', danger: true })))
      return
    for (const item of items) await api.purge(item.id).catch(fail)
    load()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Trash</h1>
          <p className="text-sm text-muted">Deleted subjects, exams and material wait here (in the trash/ folder) until you remove them for good.</p>
        </div>
        {!!items?.length && (
          <Button onClick={emptyTrash}>
            <Trash2 className="size-4" /> Empty trash
          </Button>
        )}
      </div>

      {!items ? (
        <Spinner className="mx-auto size-6 text-muted" />
      ) : items.length === 0 ? (
        <Empty icon="🗑️" title="Trash is empty" />
      ) : (
        <div className="space-y-2">
          {items.map((item) => {
            const { label, icon: Icon } = KINDS[item.kind]
            return (
              <Card key={item.id} className="flex items-center gap-3 p-4">
                <Icon className="size-5 shrink-0 text-muted" />
                <div className="min-w-0 flex-1">
                  <div dir="auto" className="truncate text-left font-medium">
                    {item.label}
                  </div>
                  <div className="text-xs text-muted">
                    {label} · {item.subject} · deleted {timeAgo(item.deletedAt)}
                  </div>
                </div>
                <Button size="sm" onClick={() => restore(item)}>
                  <RotateCcw className="size-4" /> Restore
                </Button>
                <Button size="sm" variant="ghost" className="text-bad hover:text-bad" onClick={() => purge(item)} aria-label="Delete forever">
                  <Trash2 className="size-4" />
                </Button>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
