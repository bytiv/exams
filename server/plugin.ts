// Serves the content to the app.
// Dev: /data/* is read live from content/, /api/* is the local API, and the app is told when files change.
// Build: every exam is embedded in index.html (material, requests and trash are never included), and
// singleFile() inlines the JS and CSS, so the published site is one self-contained file.
import fs from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import type { Plugin } from 'vite'
import type { Exam } from '../src/lib/schema.ts'
import { handleApi } from './api.ts'
import { loadContent } from './catalog.ts'
import { AUDIO_HOST, audioDir, ensureVoiceServer } from './audio.ts'
import { P, setRoot } from './paths.ts'

export function contentPlugin(): Plugin {
  let cache: ReturnType<typeof loadContent> | null = null
  const load = () => (cache ??= loadContent())

  return {
    name: 'exams-content',

    configResolved(config) {
      setRoot(config.root)
    },

    configureServer(server) {
      // The voice server (for making lesson and question audio) starts with the dev server; see server/audio.ts.
      ensureVoiceServer().catch((e: Error) => console.warn(`Voice server: ${e.message}`))

      server.middlewares.use((req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        if (url.pathname.startsWith('/api/')) return void handleApi(req, res)
        if (url.pathname === '/data/catalog.json') return json(res, load().catalog)
        const m = /^\/data\/subjects\/([^/]+)\/exams\/([^/]+)\.json$/.exec(url.pathname)
        if (m) {
          const [subject, id] = [decodeURIComponent(m[1]), decodeURIComponent(m[2])]
          const found = load().exams.find((e) => e.subject === subject && e.id === id)
          return found ? json(res, found.exam) : json(res, { error: 'Exam not found' }, 404)
        }
        const audio = /^\/data\/subjects\/([^/]+)\/audio\/([^/]+)\/((?:page|check)-\d+\.mp3|q-[\w-]+\.mp3)$/.exec(url.pathname)
        if (audio) return sendAudio(req, res, path.join(audioDir(decodeURIComponent(audio[1]), decodeURIComponent(audio[2])), audio[3]))
        next()
      })

      let timer: ReturnType<typeof setTimeout> | undefined
      server.watcher.on('all', (_event, file) => {
        if (!file.startsWith(P.subjects) && !file.startsWith(P.trash)) return
        cache = null
        clearTimeout(timer)
        timer = setTimeout(() => server.ws.send({ type: 'custom', event: 'content-changed' }), 200)
      })
    },

    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        if (ctx.server) return // dev reads /data live
        const { catalog, exams } = loadContent()
        if (catalog.problems.length) throw new Error(`Invalid content files:\n${catalog.problems.join('\n')}`)
        // Audio is published only when scripts/publish.mjs has just uploaded it to Azure (PUBLISH_AUDIO=1);
        // otherwise the page carries none, so it never shows a Listen button that can't play.
        const withAudio = process.env.PUBLISH_AUDIO === '1'
        const subjects = withAudio ? catalog.subjects : catalog.subjects.map((s) => ({ ...s, exams: s.exams.map((e) => ({ ...e, audio: undefined })) }))
        const data = {
          catalog: { ...catalog, subjects },
          exams: Object.fromEntries(exams.map((e) => [`${e.subject}/${e.id}`, forPublishing(e.exam, withAudio)])),
          audioBase: withAudio ? AUDIO_HOST : undefined,
        }
        // "<" escaped so nothing in the data can close the script tag.
        const children = JSON.stringify(data).replace(/</g, '\\u003c')
        return [{ tag: 'script', attrs: { id: 'exams-data', type: 'application/json' }, children, injectTo: 'body' }]
      },
    },
  }
}

/** Inlines the built JS and CSS into index.html. */
export function singleFile(): Plugin {
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return {
    name: 'single-file',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const html = bundle['index.html']
      if (!html || html.type !== 'asset') return
      let source = String(html.source)
      for (const [name, file] of Object.entries(bundle)) {
        if (file.type === 'chunk') {
          const tag = new RegExp(`<script[^>]*src="[^"]*${escape(file.fileName)}"[^>]*></script>`)
          source = source.replace(tag, () => `<script type="module">${file.code.replace(/<\/(script)/gi, '<\\/$1')}</script>`)
          delete bundle[name]
        } else if (file.fileName.endsWith('.css')) {
          const tag = new RegExp(`<link[^>]*href="[^"]*${escape(file.fileName)}"[^>]*>`)
          source = source.replace(tag, () => `<style>${String(file.source)}</style>`)
          delete bundle[name]
        }
      }
      html.source = source
    },
  }
}

function json(res: ServerResponse, data: unknown, status = 200) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(data))
}

/** Flags are local notes for the next generation run; audio goes along only when it has been uploaded. */
const forPublishing = (exam: Exam, withAudio: boolean): Exam => ({
  ...exam,
  audio: withAudio ? exam.audio : undefined,
  questions: exam.questions.map(({ flag: _flag, ...q }) => q),
})

/** Streams a lesson MP3, honoring Range requests so the player can jump to any sentence. */
function sendAudio(req: IncomingMessage, res: ServerResponse, file: string) {
  if (!file.startsWith(P.subjects + path.sep) || /[\\/]\.\.?[\\/]/.test(file) || !fs.existsSync(file)) return json(res, { error: 'Audio not found' }, 404)
  const size = fs.statSync(file).size
  res.setHeader('Content-Type', 'audio/mpeg')
  res.setHeader('Accept-Ranges', 'bytes')
  res.setHeader('Cache-Control', 'no-store')
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '')
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
    if (start >= size || start > end) {
      res.statusCode = 416
      res.setHeader('Content-Range', `bytes */${size}`)
      return res.end()
    }
    res.statusCode = 206
    res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`)
    res.setHeader('Content-Length', end - start + 1)
    return fs.createReadStream(file, { start, end }).pipe(res)
  }
  res.setHeader('Content-Length', size)
  fs.createReadStream(file).pipe(res)
}
