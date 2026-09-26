// Publishes the exams on GitHub Pages and backs up the project on GitHub:
//   1. commits a snapshot (exams, requests, settings, the app; material is gitignored and never leaves this PC)
//   2. builds the site: one index.html with every exam
//   3. force-pushes that file as the only file on the gh-pages branch (what GitHub Pages serves)
//   4. pushes main (the snapshot history)
//   npm run publish            snapshot, build and push
//   npm run publish -- --dry   build and prepare, no snapshot and no push
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const run = (cmd, args, cwd = root) => execFileSync(cmd, args, { cwd, stdio: ['ignore', 'inherit', 'inherit'] })

const dry = process.argv.includes('--dry')
const stamp = new Date().toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' }) // 2026-09-26 14:05

if (!dry && execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim()) {
  run('git', ['add', '-A'])
  run('git', ['commit', '-q', '-m', `Snapshot ${stamp}`])
  console.log('Saved a local snapshot (history stays on this PC).')
}

// Always a production build: when started from the dev server, NODE_ENV=development would leak in
// and produce a development build that shows the local-only buttons.
execFileSync('npm', ['run', 'build', '--silent'], { cwd: root, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, NODE_ENV: 'production' } })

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
  run('git', ['push', '-q', '--force', remote, 'gh-pages'], site)
  console.log(`Published: ${url}`)
  run('git', ['push', '-q', 'origin', 'main'])
  console.log('Backed up main on GitHub (without material).')
}
