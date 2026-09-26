// Serves the content to the app.
// Dev: /data/* is read live from content/, /api/* is the local API, and the app is told when files change.
// Build: every exam is embedded in index.html (material, requests and trash are never included), and
// singleFile() inlines the JS and CSS, so the published site is one self-contained file.
import type { ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import type { Exam } from '../src/lib/schema.ts'
import { handleApi } from './api.ts'
import { loadContent } from './catalog.ts'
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
        const data = { catalog, exams: Object.fromEntries(exams.map((e) => [`${e.subject}/${e.id}`, withoutFlags(e.exam)])) }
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

/** Flags are local notes for the next generation run; they aren't published. */
const withoutFlags = (exam: Exam): Exam => ({
  ...exam,
  questions: exam.questions.map(({ flag: _flag, ...q }) => q),
})
