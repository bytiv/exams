// Edit an exam with Claude (local app only): say what's wrong or what to change, and Claude edits just that.
// The server saves the current version to Trash first, so the edit can be undone from there.
import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { Dialog, useUi } from '../../components/overlays.tsx'
import { Button, Spinner, inputClass } from '../../components/ui.tsx'
import { api, getEffort, getModel, type Effort, type Model } from '../../lib/api.ts'
import type { ExamSummary, SubjectSummary } from '../../lib/schema.ts'
import { RunWith } from './NewExamSheet.tsx'

export default function EditSheet({ subject, exam, onClose }: { subject: SubjectSummary; exam: ExamSummary; onClose: () => void }) {
  const { toast } = useUi()
  const [notes, setNotes] = useState('')
  const [effort, setEffort] = useState<Effort>(getEffort)
  const [model, setModel] = useState<Model>(getModel)
  const [busy, setBusy] = useState(false)

  const send = async () => {
    setBusy(true)
    try {
      const { id } = await api.createRequest(subject.slug, { mode: 'edit', exam: exam.id, material: [], notes: notes.trim(), model, effort })
      await api.generate({ effort, model }).then(
        (s) => toast(s.runs.some((r) => r.key === `${subject.slug}/${id}`) ? 'Claude is editing the exam…' : 'Queued: Claude edits it as soon as a run finishes'),
        (e: Error) => toast(`Saved, but it didn't start: ${e.message}`, { tone: 'error' }),
      )
      onClose()
    } catch (e) {
      toast((e as Error).message, { tone: 'error' })
      setBusy(false)
    }
  }

  return (
    <Dialog open title="Edit with Claude" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-muted">
          Tell Claude what's wrong with <b dir="auto" className="text-ink">{exam.title}</b> or what to change. It changes only that, keeps your progress on the
          questions it doesn't touch, and re-records any audio that changes. The current version goes to Trash first, so you can undo.
        </p>
        <textarea
          dir="auto"
          rows={5}
          autoFocus
          className={inputClass}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. Question 3 has two correct answers. The explanations are too long. Add more on the Puritans. Make the lesson shorter."
        />
        <RunWith model={model} setModel={setModel} effort={effort} setEffort={setEffort} />
        <Button variant="primary" size="lg" className="w-full" disabled={!notes.trim() || busy} onClick={send}>
          {busy ? <Spinner /> : <Sparkles className="size-5" />} Send to Claude
        </Button>
      </div>
    </Dialog>
  )
}
