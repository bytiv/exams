// Lesson → exam as two steps. Showing step 1 done gives a head start, which makes finishing more likely.
import { Check } from 'lucide-react'
import { cx } from '../../components/ui.tsx'

export default function Steps({ lessonDone }: { lessonDone: boolean }) {
  return (
    <div className="mx-auto flex w-full max-w-60 items-center gap-2 text-xs font-semibold" aria-label={lessonDone ? 'Step 2 of 2: the exam' : 'Step 1 of 2: the lesson'}>
      <span className={cx('flex items-center gap-1.5', lessonDone ? 'text-good' : 'text-accent-ink')}>
        <span className={cx('grid size-5 place-items-center rounded-full text-[11px] text-white', lessonDone ? 'bg-good' : 'bg-accent')}>
          {lessonDone ? <Check className="size-3" strokeWidth={3.5} /> : '1'}
        </span>
        Lesson
      </span>
      <span className="h-0.5 flex-1 overflow-hidden rounded-full bg-line">
        <span className={cx('block h-full bg-good transition-[width] duration-700 ease-out-expo', lessonDone ? 'w-full' : 'w-0')} />
      </span>
      <span className={cx('flex items-center gap-1.5', lessonDone ? 'text-accent-ink' : 'text-muted')}>
        <span className={cx('grid size-5 place-items-center rounded-full text-[11px]', lessonDone ? 'bg-accent text-white' : 'bg-sunken')}>2</span>
        Exam
      </span>
    </div>
  )
}
