// Deleting from the app moves things into trash/<id>/item/ (gitignored) so they can be restored.
import fs from 'node:fs'
import path from 'node:path'
import { HttpError, P, listDirs, readJson, seg, uniquePath, writeJson } from './paths.ts'

/** `version`: an exam as it was before an edit with Claude (a copy; the exam itself stays). */
export type TrashKind = 'subject' | 'exam' | 'batch' | 'file' | 'request' | 'version'

export type TrashItem = {
  id: string
  kind: TrashKind
  label: string
  subject: string
  /** Relative to the project root. */
  originalPath: string
  deletedAt: string
  /** A deleted exam's audio folder (relative to the project root), kept in trash/<id>/audio/ until it's restored. */
  audio?: string
}

/** `audio`: a deleted exam's audio folder, which goes to Trash with it. */
export function moveToTrash(abs: string, info: { kind: TrashKind; label: string; subject: string; audio?: string }, keep = false): TrashItem {
  if (!fs.existsSync(abs)) throw new HttpError(404, 'Not found')
  const { audio, ...rest } = info
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const itemDir = path.join(P.trash, id, 'item')
  fs.mkdirSync(itemDir, { recursive: true })
  if (keep) fs.copyFileSync(abs, path.join(itemDir, path.basename(abs)))
  else fs.renameSync(abs, path.join(itemDir, path.basename(abs)))
  const item: TrashItem = { ...rest, id, originalPath: path.relative(P.root, abs), deletedAt: new Date().toISOString() }
  if (audio && fs.existsSync(audio)) {
    fs.renameSync(audio, path.join(P.trash, id, 'audio'))
    item.audio = path.relative(P.root, audio)
  }
  writeJson(path.join(P.trash, id, 'meta.json'), item)
  return item
}

export function listTrash(): TrashItem[] {
  return listDirs(P.trash)
    .flatMap((id) => {
      try {
        return [readJson<TrashItem>(path.join(P.trash, id, 'meta.json'))]
      } catch {
        return []
      }
    })
    .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt))
}

export function restoreFromTrash(id: string): string {
  const dir = path.join(P.trash, seg(id))
  const item = readJson<TrashItem>(path.join(dir, 'meta.json'))
  let dest = path.resolve(P.root, item.originalPath)
  if (!dest.startsWith(P.subjects + path.sep)) throw new HttpError(400, 'Bad original path')
  if (item.kind !== 'subject' && !fs.existsSync(path.join(P.subjects, item.subject, 'subject.json')))
    throw new HttpError(409, `Restore the subject "${item.subject}" first`)
  if (item.kind === 'version' && fs.existsSync(dest)) {
    // Undoing an edit: the edited exam goes to Trash in turn, and the earlier version takes its place.
    const title = readJson<{ title?: string }>(dest).title ?? path.basename(dest)
    moveToTrash(dest, { kind: 'version', label: `Replaced by an earlier version: ${title}`, subject: item.subject })
  } else dest = uniquePath(dest)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.renameSync(path.join(dir, 'item', path.basename(item.originalPath)), dest)
  // An exam's audio comes back with it, into the folder of the id it's restored under (the next publish uploads it).
  const audio = path.join(dir, 'audio')
  const audioDest = path.join(P.subjects, item.subject, 'audio', path.basename(dest, '.json'))
  if (item.audio && fs.existsSync(audio) && !fs.existsSync(audioDest)) {
    fs.mkdirSync(path.dirname(audioDest), { recursive: true })
    fs.renameSync(audio, audioDest)
  }
  fs.rmSync(dir, { recursive: true, force: true })
  return path.relative(P.root, dest)
}

export function purgeFromTrash(id: string) {
  fs.rmSync(path.join(P.trash, seg(id)), { recursive: true, force: true })
}
