// Publishes the exams on Azure (the page the phone opens) and on GitHub Pages, and backs up the project on GitHub:
//   1. commits a snapshot (exams, requests, settings, the app; material is gitignored and never leaves this PC)
//   2. uploads new and changed lesson/question audio to Azure Blob storage (public, played by the page), and removes
//      the audio of exams that no longer exist
//   3. builds the site: one index.html with every exam (with audio, if the upload worked)
//   4. uploads that file to Azure, always at the same address (it needs no GitHub workflow, so it's live right away)
//   5. force-pushes it as the only file on the gh-pages branch (what GitHub Pages serves)
//   6. pushes main (the snapshot history)
//   npm run publish            snapshot, build and push
//   npm run publish -- --dry   build and prepare, no snapshot and no push
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const run = (cmd, args, cwd = root) => execFileSync(cmd, args, { cwd, stdio: ['ignore', 'inherit', 'inherit'] })

const dry = process.argv.includes('--dry')
const AZURE = { account: 'examsaudio15246', container: 'audio' } // keep in sync with AZURE in server/audio.ts
const stamp = new Date().toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' }) // 2026-09-26 14:05

if (!dry && execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim()) {
  run('git', ['add', '-A'])
  run('git', ['commit', '-q', '-m', `Snapshot ${stamp}`])
  console.log('Saved a local snapshot (history stays on this PC).')
}

const withAudio = !dry && uploadAudio()

// Always a production build: when started from the dev server, NODE_ENV=development would leak in
// and produce a development build that shows the local-only buttons.
execFileSync('npm', ['run', 'build', '--silent'], {
  cwd: root,
  stdio: ['ignore', 'inherit', 'inherit'],
  env: { ...process.env, NODE_ENV: 'production', PUBLISH_AUDIO: withAudio ? '1' : '' },
})

const remote = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8' }).trim()
const repo = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/.exec(remote)
if (!repo) throw new Error(`origin is not a GitHub repo: ${remote}`)
const url = `https://${repo[1].toLowerCase()}.github.io/${repo[2]}/`

const site = path.join(root, '.cache', 'site')
fs.rmSync(site, { recursive: true, force: true })
fs.mkdirSync(site, { recursive: true })
fs.copyFileSync(path.join(root, 'dist', 'index.html'), path.join(site, 'index.html'))
fs.writeFileSync(path.join(site, '.nojekyll'), '')
run('git', ['init', '-q', '-b', 'gh-pages'], site)
run('git', ['add', '-A'], site)
run('git', ['commit', '-q', '-m', `Publish exams ${stamp}`], site)

if (dry) {
  console.log(`Dry run: ready in ${site}, not pushed. Would publish to ${url}`)
} else {
  const page = uploadPage()
  run('git', ['push', '-q', '--force', remote, 'gh-pages'], site)
  console.log(`Pushed to GitHub Pages: ${url}`)
  run('git', ['push', '-q', 'origin', 'main'])
  console.log('Backed up main on GitHub (without material).')
  if (page.error) throw new Error(`The page didn't reach Azure, so the phone still shows the previous version: ${page.error}`)
  console.log(`Published: ${page.url}`)
}

/** Uploads the built page to Azure, always at the same address. Browsers check for a newer one each time they open it. */
function uploadPage() {
  const { account, container } = AZURE
  try {
    execFileSync(
      'az',
      ['storage', 'blob', 'upload', '--account-name', account, '--container-name', container, '--name', 'index.html', '--file', path.join(root, 'dist', 'index.html'),
        '--overwrite', 'true', '--content-type', 'text/html; charset=utf-8', '--content-cache-control', 'no-cache', '--auth-mode', 'key', '--output', 'none'],
      { cwd: root, stdio: ['ignore', 'ignore', 'pipe'] },
    )
  } catch (e) {
    return { error: String(e.stderr ?? e.message).trim().split('\n').pop() }
  }
  return { url: `https://${account}.blob.core.windows.net/${container}/index.html` }
}

/**
 * Uploads the MP3s under content/subjects/<subject>/audio/ that are new or changed since the last upload (remembered in
 * .cache/azure-uploaded.json) to the public Azure container, keeping their folder layout. Returns whether the
 * published page can play audio; if the upload fails it's published without audio rather than with broken buttons.
 */
function uploadAudio() {
  const { account, container } = AZURE
  const subjects = path.join(root, 'content', 'subjects')
  const record = path.join(root, '.cache', 'azure-uploaded.json')
  const uploaded = fs.existsSync(record) ? JSON.parse(fs.readFileSync(record, 'utf8')) : {}
  const examExists = (subject, exam) => fs.existsSync(path.join(subjects, subject, 'exams', `${exam}.json`))
  pruneAudio(account, container, examExists, uploaded)
  fs.writeFileSync(record, JSON.stringify(uploaded, null, 1))
  const files = []
  for (const subject of fs.readdirSync(subjects)) {
    const audio = path.join(subjects, subject, 'audio')
    if (!fs.existsSync(audio)) continue
    for (const exam of fs.readdirSync(audio).filter((e) => examExists(subject, e)))
      for (const name of fs.readdirSync(path.join(audio, exam)).filter((n) => n.endsWith('.mp3'))) {
        const rel = `${subject}/audio/${exam}/${name}`
        const stat = fs.statSync(path.join(subjects, rel))
        files.push({ rel, stamp: `${stat.size}:${Math.round(stat.mtimeMs)}` })
      }
  }
  const changed = files.filter((f) => uploaded[f.rel] !== f.stamp)
  if (!changed.length) {
    console.log(`Audio: all ${files.length} file(s) already on Azure.`)
    return files.length > 0
  }
  const staging = path.join(root, '.cache', 'upload')
  fs.rmSync(staging, { recursive: true, force: true })
  for (const f of changed) {
    fs.mkdirSync(path.dirname(path.join(staging, f.rel)), { recursive: true })
    fs.copyFileSync(path.join(subjects, f.rel), path.join(staging, f.rel))
  }
  try {
    execFileSync(
      'az',
      ['storage', 'blob', 'upload-batch', '--account-name', account, '--destination', container, '--source', staging, '--overwrite', 'true',
        '--content-type', 'audio/mpeg', '--content-cache-control', 'public, max-age=31536000', '--auth-mode', 'key', '--output', 'none'],
      { cwd: root, stdio: ['ignore', 'ignore', 'pipe'] },
    )
  } catch (e) {
    console.warn(`Audio upload to Azure failed, so this publish has no audio: ${String(e.stderr ?? e.message).trim().split('\n').pop()}`)
    return false
  }
  for (const f of changed) uploaded[f.rel] = f.stamp
  fs.writeFileSync(record, JSON.stringify(uploaded, null, 1))
  fs.rmSync(staging, { recursive: true, force: true })
  console.log(`Audio: uploaded ${changed.length} new or changed file(s) to Azure.`)
  return true
}

/**
 * Deletes from Azure the audio of exams that no longer exist. The app deletes it when an exam is deleted; this catches
 * whatever that missed (deleted while offline, say), and drops it from the upload record.
 */
function pruneAudio(account, container, examExists, uploaded) {
  const az = (args) => execFileSync('az', [...args, '--account-name', account, '--auth-mode', 'key'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  let names
  try {
    names = JSON.parse(az(['storage', 'blob', 'list', '--container-name', container, '--num-results', '*', '--query', '[].name', '--output', 'json']))
  } catch (e) {
    console.warn(`Couldn't list the audio on Azure, so nothing old was removed: ${String(e.stderr ?? e.message).trim().split('\n').pop()}`)
    return
  }
  const gone = new Set(
    names
      .map((name) => name.split('/'))
      .filter(([subject, kind, exam]) => kind === 'audio' && exam && !examExists(subject, exam))
      .map((parts) => parts.slice(0, 3).join('/'))
      .filter((prefix) => !/[*?[\]]/.test(prefix)), // a wildcard in the pattern would match other exams' audio
  )
  for (const prefix of gone) {
    try {
      az(['storage', 'blob', 'delete-batch', '--source', container, '--pattern', `${prefix}/*`, '--output', 'none'])
      for (const key of Object.keys(uploaded)) if (key.startsWith(`${prefix}/`)) delete uploaded[key]
    } catch (e) {
      console.warn(`Couldn't remove ${prefix} from Azure: ${String(e.stderr ?? e.message).trim().split('\n').pop()}`)
    }
  }
  if (gone.size) console.log(`Audio: removed the audio of ${gone.size} deleted exam(s) from Azure.`)
}
