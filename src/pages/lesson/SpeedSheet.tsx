// Reading speed for lesson audio: quick picks (1×, 1.25×, 1.5×, 1.75×, 2×) and a slider in 0.05 steps.
// It changes the playing audio straight away and is remembered.
import { Dialog } from '../../components/overlays.tsx'
import { cx } from '../../components/ui.tsx'
import { SPEEDS } from '../../lib/player.ts'

export const formatSpeed = (v: number) => `${Number(v.toFixed(2))}×`

export default function SpeedSheet({ speed, onChange, onClose }: { speed: number; onChange: (v: number) => void; onClose: () => void }) {
  return (
    <Dialog open title="Reading speed" onClose={onClose}>
      <div className="space-y-6 pb-1">
        <div className="text-center text-5xl font-bold tabular-nums tracking-tight text-accent-ink">{formatSpeed(speed)}</div>
        <div className="space-y-2">
          <input
            type="range"
            min={1}
            max={2}
            step={0.05}
            value={speed}
            onChange={(e) => onChange(Number(e.target.value))}
            // Scrolling over the slider nudges it by 0.05.
            onWheel={(e) => onChange(speed + (e.deltaY < 0 ? 0.05 : -0.05))}
            className="w-full accent-[var(--accent)]"
            aria-label="Reading speed"
          />
          <div className="flex justify-between text-xs font-medium text-muted">
            {SPEEDS.map((v) => (
              <span key={v}>{formatSpeed(v)}</span>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-5 gap-2">
          {SPEEDS.map((v) => (
            <button
              key={v}
              onClick={() => onChange(v)}
              className={cx(
                'rounded-2xl py-2.5 text-sm font-semibold tabular-nums transition active:scale-95',
                Math.abs(speed - v) < 0.001 ? 'bg-accent text-white shadow-glow' : 'bg-sunken text-ink hover:bg-accent-soft',
              )}
            >
              {formatSpeed(v)}
            </button>
          ))}
        </div>
        <p className="text-center text-xs text-muted">Changes the audio as it plays. The voice keeps its pitch.</p>
      </div>
    </Dialog>
  )
}
