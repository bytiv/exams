// Deleting from the app moves things into trash/<id>/item/ (gitignored) so they can be restored.
import fs from 'node:fs'
import path from 'node:path'
import { HttpError, P, listDirs, readJson, seg, uniquePath, writeJson } from './paths.ts'

export type TrashKind = 'subject' | 'exam' | 'batch' | 'file' | 'request'

export type TrashItem = {
  id: string
  kind: TrashKind
  label: string
  subject: string
  /** Relative to the project root. */
  originalPath: string
  deletedAt: string
}

export function moveToTrash(abs: string, info: { kind: TrashKind; label: string; subject: string }): TrashItem {
  if (!fs.existsSync(abs)) throw new HttpError(404, 'Not found')
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const itemDir = path.join(P.trash, id, 'item')
  fs.mkdirSync(itemDir, { recursive: true })
  fs.renameSync(abs, path.join(itemDir, path.basename(abs)))
  const item: TrashItem = { ...info, id, originalPath: path.relative(P.root, abs), deletedAt: new Date().toISOString() }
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
  dest = uniquePath(dest)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.renameSync(path.join(dir, 'item', path.basename(item.originalPath)), dest)
  fs.rmSync(dir, { recursive: true, force: true })
  return path.relative(P.root, dest)
}

export function purgeFromTrash(id: string) {
  fs.rmSync(path.join(P.trash, seg(id)), { recursive: true, force: true })
}
