import fs from 'node:fs'
import path from 'node:path'
export { slugify } from '../src/lib/text.ts'

/** Project folders. `setRoot` is called with Vite's root when the dev server/build starts. */
export const P = { root: process.cwd(), subjects: '', trash: '' }
setRoot(process.cwd())

export function setRoot(root: string) {
  P.root = root
  P.subjects = path.join(root, 'content', 'subjects')
  P.trash = path.join(root, 'trash')
}

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** A single folder/file name from a URL or form: no separators, no "..", no hidden names. */
export function seg(value: unknown): string {
  if (typeof value !== 'string' || !value || value.startsWith('.') || /[\\/\0]/.test(value))
    throw new HttpError(400, `Invalid name: ${String(value)}`)
  return value
}

/** A readable folder/file name: keeps Arabic and other letters, drops characters file systems dislike. */
export const safeName = (s: string) =>
  s.replace(/[\\/:*?"<>|\0-\x1f]/g, '-').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 120)

export function uniquePath(p: string): string {
  if (!fs.existsSync(p)) return p
  const ext = path.extname(p)
  const base = p.slice(0, p.length - ext.length)
  for (let i = 1; ; i++) {
    const candidate = `${base} (${i})${ext}`
    if (!fs.existsSync(candidate)) return candidate
  }
}

export const today = () => new Date().toLocaleDateString('en-CA') // YYYY-MM-DD, local time

export function readJson<T = unknown>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T
}

export function writeJson(file: string, data: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
}

export function listDirs(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
      .map((d) => d.name)
      .sort()
  } catch {
    return []
  }
}

export function listFiles(dir: string, ext: string): string[] {
  try {
    return fs
      .readdirSync(dir)
      .filter((n) => n.endsWith(ext) && !n.startsWith('.'))
      .sort()
  } catch {
    return []
  }
}
