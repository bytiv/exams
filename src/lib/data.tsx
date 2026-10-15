import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Catalog, Exam } from './schema.ts'

type CatalogState = {
  catalog: Catalog | null
  error: string | null
  /** Bumps whenever content changes on disk (local mode), so views can refetch. */
  version: number
  reload: () => void
}

const CatalogContext = createContext<CatalogState>({ catalog: null, error: null, version: 0, reload: () => {} })

/** In the published single-file site every exam is embedded in index.html (see server/plugin.ts). */
const embedded = (() => {
  const text = document.getElementById('exams-data')?.textContent
  return text ? (JSON.parse(text) as { catalog: Catalog; exams: Record<string, Exam>; audioBase?: string }) : null
})()

/** Where the published page plays audio from (Azure); locally the dev server serves the audio folders. */
export const audioBase = embedded?.audioBase

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw new Error(res.status === 404 ? 'Not found' : `Request failed (${res.status})`)
  return (await res.json()) as T
}

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)

  const reload = useCallback(() => {
    ;(embedded ? Promise.resolve(embedded.catalog) : getJson<Catalog>('/data/catalog.json'))
      .then((c) => {
        setCatalog(c)
        setError(null)
      })
      .catch((e: Error) => setError(e.message))
    setVersion((v) => v + 1)
  }, [])

  useEffect(reload, [reload])

  useEffect(() => {
    const hot = import.meta.hot
    if (!hot) return
    hot.on('content-changed', reload)
    return () => hot.off('content-changed', reload)
  }, [reload])

  return <CatalogContext.Provider value={{ catalog, error, version, reload }}>{children}</CatalogContext.Provider>
}

export const useCatalog = () => useContext(CatalogContext)

export function fetchExam(subject: string, id: string): Promise<Exam> {
  if (embedded) {
    const exam = embedded.exams[`${subject}/${id}`]
    return exam ? Promise.resolve(exam) : Promise.reject(new Error('Not found'))
  }
  return getJson<Exam>(`/data/subjects/${encodeURIComponent(subject)}/exams/${encodeURIComponent(id)}.json`)
}
