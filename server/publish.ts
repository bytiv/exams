// Publishing (scripts/publish.mjs: a snapshot commit, the audio upload to Azure, the build, its upload to Azure, the push to GitHub Pages),
// one at a time, for the Publish button and for publishing on its own once generation (and its audio) is done.
import { spawn } from 'node:child_process'
import { HttpError, P } from './paths.ts'

type Last = { ok: boolean; auto: boolean; at: string; url?: string; message?: string }
type State = { running: Promise<{ url?: string }> | null; auto: boolean; last?: Last }
// Kept on globalThis so a dev-server reload still knows a publish is under way.
const state = ((globalThis as { __examsPublish?: State }).__examsPublish ??= { running: null, auto: false })

export const isPublishing = () => !!state.running

export const publishStatus = () => ({ running: !!state.running, auto: state.auto, last: state.last })

/** Publishes, or joins the publish already under way. `auto`: started after generation, not from the button. */
export function publish(auto = false): Promise<{ url?: string }> {
  if (state.running) return state.running
  state.auto = auto
  state.running = new Promise<{ url?: string }>((resolve, reject) => {
    const proc = spawn(process.execPath, ['scripts/publish.mjs'], { cwd: P.root, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } })
    let out = ''
    proc.stdout.on('data', (d) => (out += d))
    proc.stderr.on('data', (d) => (out += d))
    proc.on('error', reject)
    proc.on('close', (code) => {
      if (code === 0) return resolve({ url: /^Published: (\S+)$/m.exec(out)?.[1] })
      const tail = out.trim().split('\n').slice(-8).join('\n')
      reject(new HttpError(500, tail || `Publishing failed (exit ${code})`))
    })
  })
    .then(
      (r) => ((state.last = { ok: true, auto, at: new Date().toISOString(), url: r.url }), r),
      (e: Error) => {
        state.last = { ok: false, auto, at: new Date().toISOString(), message: e.message }
        throw e
      },
    )
    .finally(() => (state.running = null))
  return state.running
}
