import type { ReactNode } from 'react'
import { api, type TrashItem } from '../lib/api.ts'
import { useUi } from './overlays.tsx'

/** Confirm, move to Trash, and offer Undo in a toast. Returns true if deleted. */
export function useDelete() {
  const { confirm, toast } = useUi()
  return async (opts: { title: string; message?: ReactNode; run: () => Promise<TrashItem>; after?: () => void }) => {
    const ok = await confirm({
      title: opts.title,
      message: opts.message ?? 'It goes to Trash, where you can restore it.',
      confirmLabel: 'Delete',
      danger: true,
    })
    if (!ok) return false
    try {
      const item = await opts.run()
      opts.after?.()
      toast('Moved to Trash', {
        action: {
          label: 'Undo',
          run: () =>
            api
              .restore(item.id)
              .then(() => toast('Restored'))
              .catch((e: Error) => toast(e.message, { tone: 'error' })),
        },
      })
      return true
    } catch (e) {
      toast((e as Error).message, { tone: 'error' })
      return false
    }
  }
}
