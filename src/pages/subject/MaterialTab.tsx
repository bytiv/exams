import { useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { ChevronRight, Ellipsis, File, FileImage, FileText, FolderOpen, Pencil, Plus, Trash2, Upload } from 'lucide-react'
import { Menu, MenuItem, useUi } from '../../components/overlays.tsx'
import { Badge, Button, Spinner, cx, inputClass } from '../../components/ui.tsx'
import { useDelete } from '../../components/useDelete.ts'
import { api, type Batch } from '../../lib/api.ts'
import { useCatalog } from '../../lib/data.tsx'
import { formatSize } from '../../lib/format.ts'
import type { SubjectSummary } from '../../lib/schema.ts'

export default function MaterialTab({ subject }: { subject: SubjectSummary }) {
  const { version } = useCatalog()
  const { prompt, toast } = useUi()
  const remove = useDelete()
  const [title, setTitle] = useState('')
  const [batches, setBatches] = useState<Batch[] | null>(null)
  const [uploading, setUploading] = useState<string | null>(null)
  const [open, setOpen] = useState<string[]>([])
  const toggle = (name: string) => setOpen((o) => (o.includes(name) ? o.filter((n) => n !== name) : [...o, name]))
  const slug = subject.slug
  const fail = (e: Error) => toast(e.message, { tone: 'error' })

  const load = useCallback(
    () => api.material(slug).then(setBatches).catch((e: Error) => toast(e.message, { tone: 'error' })),
    [slug, toast],
  )
  useEffect(() => {
    load()
  }, [load, version])

  const createBatch = async () => {
    const res = await api.createBatch(slug, title)
    setTitle('')
    await load()
    return res.name
  }

  const upload = async (batch: string, files: File[]) => {
    if (!files.length) return
    setUploading(batch)
    try {
      for (const f of files) await api.upload(slug, batch, f)
      toast(`Added ${files.length} file${files.length === 1 ? '' : 's'} to ${batch}`)
    } catch (e) {
      fail(e as Error)
    } finally {
      setUploading(null)
      load()
    }
  }

  return (
    <div className="space-y-6">
      <DropZone
        onFiles={async (files) => upload(await createBatch(), files)}
        className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-line p-6 text-center transition hover:border-accent/50"
        activeClassName="border-accent bg-accent-soft"
      >
        {(pick) => (
          <>
            <Upload className="size-6 text-muted" />
            <p className="text-sm">
              Drop files to add them as a new batch {uploading && <Spinner className="ms-1 inline" />}
              <span className="block text-xs text-muted">Each upload gets its own dated folder on your PC.</span>
            </p>
            <div className="flex w-full max-w-lg flex-wrap justify-center gap-2">
              <input
                dir="auto"
                className={cx(inputClass, 'min-w-48 flex-1')}
                placeholder="Title (optional), e.g. Lecture 5"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <Button onClick={pick}>
                <Upload className="size-4" /> Choose files
              </Button>
              <Button
                onClick={async () => {
                  const batch = await createBatch().catch(fail)
                  if (batch) api.open(slug, batch).catch(fail)
                }}
                title="Create an empty batch folder and open it in your file manager"
              >
                <FolderOpen className="size-4" /> New folder
              </Button>
            </div>
          </>
        )}
      </DropZone>

      {!batches ? (
        <Spinner className="mx-auto size-5 text-muted" />
      ) : batches.length === 0 ? (
        <p className="text-center text-sm text-muted">No material yet.</p>
      ) : (
        <div className="space-y-3">
          {batches.map((b) => (
            <DropZone
              key={b.name}
              onFiles={(files) => upload(b.name, files)}
              className="rounded-3xl border border-line bg-surface shadow-soft"
              activeClassName="ring-2 ring-accent"
            >
              {(pick) => (
                <>
                  <div className="flex items-center gap-3 p-4">
                    <button
                      onClick={() => toggle(b.name)}
                      aria-expanded={open.includes(b.name)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <ChevronRight className={cx('size-4 shrink-0 text-muted transition-transform', open.includes(b.name) && 'rotate-90')} />
                      <FolderOpen className="size-5 shrink-0 text-accent-ink" />
                      <div className="min-w-0 flex-1">
                        <div dir="auto" className="truncate text-left font-medium">
                          {b.title ?? b.name}
                        </div>
                        <div className="text-xs text-muted">
                          {b.title && <>{b.name} · </>}
                          {b.files.length} file{b.files.length === 1 ? '' : 's'} · {formatSize(b.files.reduce((s, f) => s + f.size, 0))}
                        </div>
                      </div>
                    </button>
                    {uploading === b.name ? <Spinner /> : !b.used && <Badge tone="accent">Not used yet</Badge>}
                    <Button size="sm" onClick={pick}>
                      <Plus className="size-4" /> <span className="hidden sm:inline">Add files</span>
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => api.open(slug, b.name).catch(fail)} title="Open in file manager">
                      <FolderOpen className="size-4" />
                    </Button>
                    <Menu trigger={<Ellipsis className="size-4" />}>
                      <MenuItem
                        onClick={async () => {
                          const t = await prompt({ title: 'Batch title', initial: b.title ?? '', placeholder: 'e.g. Lecture 5' })
                          if (t !== null) api.renameBatch(slug, b.name, t).catch(fail)
                        }}
                      >
                        <Pencil className="size-4" /> Rename
                      </MenuItem>
                      <MenuItem
                        danger
                        onClick={() => remove({ title: `Delete batch “${b.title ?? b.name}”?`, run: () => api.deleteBatch(slug, b.name) })}
                      >
                        <Trash2 className="size-4" /> Delete batch
                      </MenuItem>
                    </Menu>
                  </div>
                  {open.includes(b.name) && b.files.length > 0 && (
                    <ul className="max-h-72 overflow-y-auto border-t border-line py-1">
                      {b.files.map((f) => (
                        <li key={f.path} className="group flex items-center gap-2.5 px-4 py-1.5 text-sm">
                          <FileIcon name={f.path} />
                          <span dir="auto" className="min-w-0 flex-1 truncate text-left">
                            {f.path}
                          </span>
                          <span className="text-xs text-muted">{formatSize(f.size)}</span>
                          <button
                            onClick={() => remove({ title: `Delete “${f.path}”?`, run: () => api.deleteFile(slug, b.name, f.path) })}
                            className="rounded p-1 text-muted opacity-0 hover:text-bad group-hover:opacity-100"
                            aria-label="Delete file"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </DropZone>
          ))}
        </div>
      )}
    </div>
  )
}

function FileIcon({ name }: { name: string }) {
  const n = name.toLowerCase()
  const cls = 'size-4 shrink-0 text-muted'
  if (/\.(png|jpe?g|webp|gif|heic)$/.test(n)) return <FileImage className={cls} />
  if (/\.(pdf|md|txt|docx?|pptx?)$/.test(n)) return <FileText className={cls} />
  return <File className={cls} />
}

/** A drop target with a hidden file picker; children get a function that opens the picker. */
function DropZone({
  onFiles,
  className,
  activeClassName,
  children,
}: {
  onFiles: (files: File[]) => void
  className?: string
  activeClassName?: string
  children: (pick: () => void) => ReactNode
}) {
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files')
  return (
    <div
      className={cx(className, 'transition', over && activeClassName)}
      onDragOver={(e) => {
        if (!hasFiles(e)) return
        e.preventDefault()
        e.stopPropagation()
        setOver(true)
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        if (!hasFiles(e)) return
        e.preventDefault()
        e.stopPropagation()
        setOver(false)
        onFiles([...e.dataTransfer.files])
      }}
    >
      {children(() => input.current?.click())}
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
    </div>
  )
}
